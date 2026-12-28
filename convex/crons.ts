import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.interval("sync google accounts", { minutes: 10 }, internal.google.syncAll);
crons.interval("settle interrupted work", { minutes: 5 }, internal.cleanup.settleInterrupted);
crons.interval("forget account emails", { hours: 24 }, internal.cleanup.forgetAccountEmails);

export default crons;
