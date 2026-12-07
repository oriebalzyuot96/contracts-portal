import type { ViewerIntakeOptions } from '../../types/safety-shared-document-intake.types';
import { IntakeStatus } from '../../enums/safety-shared-intake-status.enum';
import { DEFAULT_MAX_INSPECT_BYTES } from '../../constants/safety-shared-2.constants';
/**
 * Opens a document in the viewer with the safety intake around it. A file the viewer opens by
 * itself is inspected afterwards (repairs, signatures) without holding the pages back. A file it
 * refuses (it is damaged, say) goes through the intake first, and the viewer then
 * gets the bytes the intake hands back; when the intake gives up (a password-protected file, say),
 * the viewer's own error stands.
 */
export async function openThroughIntake<T>(options: ViewerIntakeOptions<T>): Promise<T> {
  const limit = options.maxInspectBytes ?? DEFAULT_MAX_INSPECT_BYTES;
  let opened: T;
  try {
    opened = await options.open();
  } catch (error) {
    const result = await options.intake.open(await options.sourceBytes());
    if (result.status !== IntakeStatus.Ready || !result.bytes) throw error;
    return options.open(result.bytes);
  }
  void options
    .openedBytes(opened)
    .then(bytes => (bytes.length <= limit ? options.intake.open(bytes) : null))
    .catch(() => null);
  return opened;
}
