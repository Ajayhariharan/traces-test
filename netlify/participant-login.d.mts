export function loginParticipant(
  input: { participantId?: string; dob?: string; secret?: string },
  env: Record<string, string | boolean | undefined>,
  ip?: string
): Promise<{ status: number; body: Record<string, unknown> }>;
