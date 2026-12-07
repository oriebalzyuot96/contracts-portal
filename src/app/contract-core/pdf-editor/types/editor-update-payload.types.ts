import { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import type { UpdateEnvelope } from '../models/editor-update-envelope.model';

export type UpdatePayload = FieldInterfaceNew | FieldInterfaceNew[] | UpdateEnvelope;
