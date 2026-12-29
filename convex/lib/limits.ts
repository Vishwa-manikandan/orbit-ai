import { DAY, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "../_generated/api";

export const limiter = new RateLimiter(components.rateLimiter, {
  runsPerMinute: { kind: "token bucket", rate: 20, period: MINUTE },
  emailsPerDay: { kind: "fixed window", rate: 200, period: DAY },
  runsPerDay: { kind: "fixed window", rate: 500, period: DAY },
});
