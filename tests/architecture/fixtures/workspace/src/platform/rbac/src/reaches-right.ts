// Violates area-platform: platform code importing a service (rbac reading the lock store from community, in the real repo).
import { connect } from "@tutors/connect";
export const reachesRight = connect;
