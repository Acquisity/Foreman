// The fields the linear-issue guide asks every new issue to carry (ENG-23747),
// and the read-back it asks for: what Linear saved is compared with what was
// sent, so a field it dropped is written again rather than left missing.

export interface IssueFields {
  assigneeId: string;
  labelIds: string[];
  priority: number;
  projectId: string;
  stateId: string;
}

/** The selection an issueCreate asks back, so the read-back needs no second query. */
export const SAVED_FIELDS =
  "assignee { id } project { id } state { id } priority labels { nodes { id } }";

export interface SavedFields {
  assignee: { id: string } | null;
  labels: { nodes: { id: string }[] };
  priority: number;
  project: { id: string } | null;
  state: { id: string } | null;
}

/** What an issueUpdate writes again; labels are only added, so a label written since the create stays. */
export type FieldFix = Partial<Omit<IssueFields, "labelIds">> & {
  addedLabelIds?: string[];
};

/** The fields to write again, or null when Linear saved everything that was sent. */
export const fieldsToFix = (
  sent: IssueFields,
  saved: SavedFields
): FieldFix | null => {
  const labels = new Set(saved.labels.nodes.map(({ id }) => id));
  const missing = sent.labelIds.filter((id) => !labels.has(id));
  const fix: FieldFix = {
    ...(saved.assignee?.id === sent.assigneeId
      ? {}
      : { assigneeId: sent.assigneeId }),
    ...(missing.length ? { addedLabelIds: missing } : {}),
    ...(saved.priority === sent.priority ? {} : { priority: sent.priority }),
    ...(saved.project?.id === sent.projectId
      ? {}
      : { projectId: sent.projectId }),
    ...(saved.state?.id === sent.stateId ? {} : { stateId: sent.stateId }),
  };
  return Object.keys(fix).length ? fix : null;
};

/** Writes the fix and asks back what Linear saved, so the repair is read back too. */
export const FIX_FIELDS = `mutation($id:String!,$input:IssueUpdateInput!){issueUpdate(id:$id,input:$input){success issue{${SAVED_FIELDS}}}}`;

export interface FixResult {
  issueUpdate: { issue: SavedFields | null; success: boolean } | null;
}

/** The fields still wrong after a repair: what the read-back lacks, or the whole fix when the update failed. */
export const stillWrong = (
  sent: IssueFields,
  fix: FieldFix,
  result: FixResult
): FieldFix | null =>
  result.issueUpdate?.success && result.issueUpdate.issue
    ? fieldsToFix(sent, result.issueUpdate.issue)
    : fix;

/** Names the fields for a person reading the failure. */
const ID_SUFFIX = /Ids?$/u;
export const fieldNames = (fix: FieldFix) =>
  Object.keys(fix)
    .map((key) => key.replace(ID_SUFFIX, "").replace("added", "").toLowerCase())
    .join(", ");
