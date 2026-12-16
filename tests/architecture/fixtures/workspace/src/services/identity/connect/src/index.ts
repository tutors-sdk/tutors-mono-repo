// Half of a cross-package cycle: connect -> rbac -> connect (same layer, so the cycle rule fires; area-platform also fires on rbac -> connect).
import { rbac } from "@tutors/rbac";
export const connect = () => rbac;
