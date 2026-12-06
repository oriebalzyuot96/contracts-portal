import { ContractStatus, RecipientState, Tone, UserStatus } from './data.enums';

export function contractTone(status: ContractStatus): Tone {
  switch (status) {
    case ContractStatus.Active:
      return Tone.Success;
    case ContractStatus.Pending:
      return Tone.Brand;
    case ContractStatus.PartiallySigned:
      return Tone.Caution;
    case ContractStatus.NoResponse:
      return Tone.Warning;
    case ContractStatus.Rejected:
      return Tone.Danger;
    case ContractStatus.Expired:
      return Tone.Warning;
    case ContractStatus.Closed:
      return Tone.Info;
    default:
      return Tone.Neutral;
  }
}

export function userTone(status: UserStatus): Tone {
  if (status === UserStatus.Active) return Tone.Success;
  if (status === UserStatus.Invited) return Tone.Info;
  return Tone.Neutral;
}

export function recipientTone(state: RecipientState): Tone {
  if (state === RecipientState.Done) return Tone.Success;
  if (state === RecipientState.Current) return Tone.Brand;
  if (state === RecipientState.Rejected) return Tone.Danger;
  return Tone.Neutral;
}

export function initials(name: string): string {
  const parts = name.replace(/[^\p{L}\s-]/gu, ' ').split(/[\s-]+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
}
