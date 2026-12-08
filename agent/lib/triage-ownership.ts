import { choiceOf, type JevAnswer, type JevQuestion } from "./jev.js";
import type {
  HandlingPath,
  TriageClassification,
  TriageInput,
} from "./jev-decisions.js";
import {
  APPROVED_LABEL,
  AREA_KEYS,
  AREAS,
  type AreaKey,
  areaForProject,
  BUG_LABEL,
  DECLINED_LABEL,
  FALLBACK_AREA,
  FALLBACK_OWNER,
  FEATURE_REQUEST_LABEL,
  hasLabel,
  IMPROVEMENT_LABEL,
  isAreaKey,
  isCrmArea,
  NEEDS_APPROVAL_LABEL,
  ownerForArea,
  SUPPORT_OWNER,
  specificAreaForPath,
} from "./owner-map.js";

type Answers = Record<string, JevAnswer>;

const UNDETERMINED = "undetermined";

export interface Ownership {
  approval: "approved" | "needed" | "not-applicable";
  area: { key: AreaKey; label: string; matched: boolean } | null;
  assignee: string | null;
  /** Evidence showed a Bug, so an unapproved Feature Request label and its approval wait come off. */
  dropsFeature?: boolean;
  path: HandlingPath;
  releaseDeveloper: boolean;
}

export const areaQuestion = (): JevQuestion => ({
  criteria: {
    ...Object.fromEntries(
      AREA_KEYS.filter((key) => key !== FALLBACK_AREA).map((key) => [
        key,
        AREAS[key].description,
      ])
    ),
    [FALLBACK_AREA]: AREAS[FALLBACK_AREA].description,
    [UNDETERMINED]:
      "the evidence does not establish which area owns the root cause",
  },
  instructions:
    "Which product area owns the confirmed root cause and the code path it runs through? Judge from the evidence, never from the ticket title or its incoming project.",
  type: "choice",
});

const settledArea = (
  answers: Answers,
  project: string | null,
  codePath: TriageInput["codePath"],
  bar: number
): { key: AreaKey; matched: boolean } => {
  const answer = answers.area ? choiceOf(answers.area) : null;
  let key: AreaKey | null =
    answer &&
    answer.choice !== UNDETERMINED &&
    isAreaKey(answer.choice) &&
    answer.confidence >= bar
      ? answer.choice
      : null;
  if (!key && project) {
    key = areaForProject(project);
  }
  if (key && isCrmArea(key) && codePath) {
    key = specificAreaForPath(codePath.file) ?? key;
  }
  return key
    ? { key, matched: !(key === FALLBACK_AREA) }
    : { key: FALLBACK_AREA, matched: false };
};

/**
 * An unapproved feature request never closes, whatever path Jev picked: it
 * waits in Backlog with James, who approves or declines it (ENG-15932).
 */
const awaitingApproval = (none: Ownership, notes: string[]): Ownership => {
  notes.push(
    `A feature request that nobody has approved gets no developer and never closes. It waits in Backlog, labelled "${NEEDS_APPROVAL_LABEL}", for James to approve; the "${APPROVED_LABEL}" label releases it and the "${DECLINED_LABEL}" label closes it.`
  );
  return {
    ...none,
    approval: "needed",
    assignee: FALLBACK_OWNER,
    path: "Feature Request",
    releaseDeveloper: false,
  };
};

const bugAssignee = (
  area: AreaKey,
  path: HandlingPath,
  duplicate: boolean,
  closed: boolean,
  fixPending: boolean
): string | null => {
  if (duplicate || fixPending || path === "Engineering Todo") {
    return ownerForArea(area);
  }
  return path.startsWith("Support/") && !closed ? SUPPORT_OWNER : null;
};

export function resolveOwnership(context: {
  answers: Answers;
  bar: number;
  billing?: boolean;
  classification: TriageClassification;
  closed: boolean;
  duplicate: boolean;
  /** A fix main holds but production does not serve yet: the area owner follows it. */
  fixPending?: boolean;
  input: TriageInput;
  notes: string[];
  path: HandlingPath;
  project: string | null;
}): Ownership {
  const { answers, classification, duplicate, input, notes, path } = context;
  const followUp =
    classification !== "Bug" && !context.closed ? SUPPORT_OWNER : null;
  const none: Ownership = {
    approval: "not-applicable",
    area: null,
    assignee: followUp,
    path,
    releaseDeveloper: classification !== "Bug" && followUp === null,
  };
  const sandbox = input.identifier.toUpperCase().startsWith("SAN-");
  if (context.billing || (sandbox && classification !== "Feature Request")) {
    return { ...none, assignee: SUPPORT_OWNER, releaseDeveloper: false };
  }
  const place = () => {
    const area = settledArea(
      answers,
      context.project,
      input.codePath,
      context.bar
    );
    return { ...area, label: AREAS[area.key].label };
  };
  if (classification === "Bug") {
    const area = place();
    const assignee = bugAssignee(
      area.key,
      path,
      duplicate,
      context.closed,
      context.fixPending === true
    );
    if (assignee && !area.matched && assignee !== SUPPORT_OWNER) {
      notes.push(
        `The evidence does not place this in a mapped area, so it goes to ${FALLBACK_OWNER}; say which evidence is missing in the document.`
      );
    }
    const labels = input.ticketLabels ?? [];
    return {
      ...none,
      area,
      assignee,
      dropsFeature:
        hasLabel(labels, FEATURE_REQUEST_LABEL) &&
        !hasLabel(labels, APPROVED_LABEL),
    };
  }
  if (classification !== "Feature Request") {
    return none;
  }
  const request = featureOwnership(context, none, place);
  // A SAN sandbox ticket settles approval, state and Declined like any other,
  // then goes to Aaron, who runs the sandbox tests.
  return sandbox
    ? { ...request, assignee: SUPPORT_OWNER, releaseDeveloper: false }
    : request;
}

function featureOwnership(
  context: { input: TriageInput; notes: string[]; path: HandlingPath },
  none: Ownership,
  place: () => NonNullable<Ownership["area"]>
): Ownership {
  const { input, notes, path } = context;
  const labels = input.ticketLabels ?? [];
  if (hasLabel(labels, DECLINED_LABEL)) {
    notes.push(
      `A person declined this feature request ("${DECLINED_LABEL}"), so it stays Canceled.`
    );
    return {
      ...none,
      assignee: null,
      path: "Declined",
      releaseDeveloper: true,
    };
  }
  if (!hasLabel(labels, APPROVED_LABEL)) {
    return awaitingApproval(none, notes);
  }
  if (path === "Resolved by triage" || path.startsWith("Support/")) {
    return { ...none, approval: "approved" };
  }
  const area = place();
  return {
    approval: "approved",
    area,
    assignee: ownerForArea(area.key),
    path: "Engineering Todo",
    releaseDeveloper: false,
  };
}

/** A widget case is filed as an Improvement until triage proves its type (ENG-23747), so one type label stays. */
const provisionalType = (labels: string[]) =>
  labels.includes(BUG_LABEL) || labels.includes(FEATURE_REQUEST_LABEL)
    ? [IMPROVEMENT_LABEL]
    : [];

export const ownershipRoute = (
  ownership: Ownership,
  labels: string[]
): {
  addLabels: string[];
  assignee?: string;
  releaseDeveloper?: boolean;
  removeLabels?: string[];
} => {
  const removeLabels = [
    // A person's decision, Approved or Declined, ends the wait for approval,
    // and a proven Bug is no longer a feature request waiting for one.
    ...(ownership.approval === "approved" || ownership.path === "Declined"
      ? [NEEDS_APPROVAL_LABEL]
      : []),
    ...(ownership.dropsFeature
      ? [FEATURE_REQUEST_LABEL, NEEDS_APPROVAL_LABEL]
      : []),
    ...provisionalType(labels),
  ];
  return {
    addLabels: [
      ...new Set([
        ...labels,
        ...(ownership.area ? [ownership.area.label] : []),
        ...(ownership.approval === "needed" ? [NEEDS_APPROVAL_LABEL] : []),
      ]),
    ],
    ...(removeLabels.length
      ? { removeLabels: [...new Set(removeLabels)] }
      : {}),
    ...(ownership.assignee ? { assignee: ownership.assignee } : {}),
    ...(ownership.releaseDeveloper ? { releaseDeveloper: true } : {}),
  };
};
