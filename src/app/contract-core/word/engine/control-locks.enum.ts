/** Why a change is refused: it would delete a delete-locked control, or edit a content-locked one. */
export enum LockRefusal {
  Delete = 'delete',
  Edit = 'edit',
}
