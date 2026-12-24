import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.interval("sync google accounts", { minutes: 10 }, internal.google.syncAll);

export default crons;
