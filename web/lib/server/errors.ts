import { defaultStrings } from "@/lib/i18n/server";

const strings = defaultStrings();

export class UnauthorizedError extends Error {
  constructor() {
    super(strings.errors.authenticationRequired);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends Error {
  constructor() {
    super(strings.forbidden.title);
    this.name = "ForbiddenError";
  }
}
