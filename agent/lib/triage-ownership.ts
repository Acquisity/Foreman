import { choiceOf, type JevAnswer, type JevQuestion } from "./jev.js";
import type {
  HandlingPath,
  TriageClassification,
  TriageInput,
} from "./jev-decisions.js";
import {
  AREA_KEYS,
  AREAS,
  type AreaKey,
  areaForProject,
  BUG_LABEL,
  FALLBACK_AREA,
  FALLBACK_OWNER,
  FEATURE_REQUEST_LABEL,
  hasLabel,
  IMPROVEMENT_LABEL,
  isAreaKey,
  isCrmArea,
  ownerForArea,
  SUPPORT_OWNER,
  specificAreaForPath,
} from "./owner-map.js";

type Answers = Record<string, JevAnswer>;

const UNDETERMINED = "undetermined";

export interface Ownership {
  area: { key: AreaKey; matched: boolean } | null;
  assignee: string | null;
  /** Evidence showed a Bug, so a Feature type label comes off. */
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
 * A feature request never closes in triage, whatever path Jev picked: it
 * waits in Backlog with James while Fixy's feature sweep groups it and
 * #feature-requests decides it (ENG-15932, ENG-23988). No label records that
 * decision, so triage never reads one.
 */
const awaitingDecision = (none: Ownership, notes: string[]): Ownership => {
  notes.push(
    "A feature request gets no developer and never closes in triage. It waits in Backlog with James while Fixy's feature sweep and #feature-requests decide it."
  );
  return {
    ...none,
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
    area: null,
    assignee: followUp,
    path,
    releaseDeveloper: classification !== "Bug" && followUp === null,
  };
  const sandbox = input.identifier.toUpperCase().startsWith("SAN-");
  if (context.billing || (sandbox && classification !== "Feature Request")) {
    return { ...none, assignee: SUPPORT_OWNER, releaseDeveloper: false };
  }
  if (classification === "Bug") {
    const area = settledArea(
      answers,
      context.project,
      input.codePath,
      context.bar
    );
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
    return {
      ...none,
      area,
      assignee,
      dropsFeature: hasLabel(input.ticketLabels ?? [], FEATURE_REQUEST_LABEL),
    };
  }
  if (classification !== "Feature Request") {
    return none;
  }
  const request = awaitingDecision(none, context.notes);
  // A SAN sandbox ticket settles its path and state like any other, then goes
  // to Aaron, who runs the sandbox tests.
  return sandbox ? { ...request, assignee: SUPPORT_OWNER } : request;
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
    // A proven Bug is no longer a feature request.
    ...(ownership.dropsFeature ? [FEATURE_REQUEST_LABEL] : []),
    ...provisionalType(labels),
  ];
  return {
    addLabels: [...new Set(labels)],
    ...(removeLabels.length
      ? { removeLabels: [...new Set(removeLabels)] }
      : {}),
    ...(ownership.assignee ? { assignee: ownership.assignee } : {}),
    ...(ownership.releaseDeveloper ? { releaseDeveloper: true } : {}),
  };
};
