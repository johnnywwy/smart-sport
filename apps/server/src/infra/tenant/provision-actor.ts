import { z } from "zod";
export const provisionActorSchema = z.strictObject({
  userId: z.uuid(),
  identityId: z.uuid(),
  orgId: z.uuid(),
  traceId: z.uuid(),
});
export type ProvisionActor = z.infer<typeof provisionActorSchema>;
