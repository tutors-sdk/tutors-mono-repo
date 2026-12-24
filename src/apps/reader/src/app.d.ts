/// <reference types="$app/types" />

import type { Actor } from "@tutors/identity";

declare global {
  const APP_VERSION: string;
  namespace App {
    interface Error {
      /** The course a missing page belongs to, when the course itself exists. */
      courseId?: string;
    }
    interface Locals {
      locale: string;
      /** Verified identity for this request, resolved by the server adapter. */
      actor: Actor | null;
      /** Correlation id set by the request logger hook; echoed as x-request-id. */
      requestId?: string;
    }
    // interface PageData {}
    // interface PageState {}
    // interface Platform {}
  }
}

export {};
