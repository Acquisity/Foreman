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

/** The fields to write again, or null when Linear saved everything that was sent. */
export const fieldsToFix = (
  sent: IssueFields,
  saved: SavedFields
): Partial<IssueFields> | null => {
  const labels = new Set(saved.labels.nodes.map(({ id }) => id));
  const fix: Partial<IssueFields> = {
    ...(saved.assignee?.id === sent.assigneeId
      ? {}
      : { assigneeId: sent.assigneeId }),
    ...(sent.labelIds.every((id) => labels.has(id))
      ? {}
      : { labelIds: [...new Set([...labels, ...sent.labelIds])] }),
    ...(saved.priority === sent.priority ? {} : { priority: sent.priority }),
    ...(saved.project?.id === sent.projectId
      ? {}
      : { projectId: sent.projectId }),
    ...(saved.state?.id === sent.stateId ? {} : { stateId: sent.stateId }),
  };
  return Object.keys(fix).length ? fix : null;
};

export const FIX_FIELDS =
  "mutation($id:String!,$input:IssueUpdateInput!){issueUpdate(id:$id,input:$input){success}}";
