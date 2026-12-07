import { compact, type Parsed, readString, validateEmail, validateNewPassword } from "./common";

export type SignUpInput = {
  fullName: string;
  email: string;
  password: string;
  licenseNo: string;
};
export type SignUpField = "fullName" | "email" | "password" | "licenseNo";

// PRC license numbers are digits; allow letters and dashes in case of other formats.
const LICENSE_RE = /^[A-Za-z0-9-]{4,20}$/;

export function parseSignUp(form: FormData): Parsed<SignUpInput, SignUpField> {
  const data: SignUpInput = {
    fullName: readString(form, "fullName").replace(/\s+/g, " "),
    email: readString(form, "email").toLowerCase(),
    password: readString(form, "password", false),
    licenseNo: readString(form, "licenseNo"),
  };
  const errors = compact<SignUpField>({
    fullName:
      data.fullName.length < 2
        ? "Enter your full name."
        : data.fullName.length > 100
          ? "Use at most 100 characters."
          : undefined,
    email: validateEmail(data.email),
    password: validateNewPassword(data.password),
    licenseNo: !data.licenseNo
      ? "Enter your PRC license number."
      : !LICENSE_RE.test(data.licenseNo)
        ? "Use 4 to 20 letters, digits or dashes."
        : undefined,
  });
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data };
}

export type LoginInput = { email: string; password: string };
export type LoginField = "email" | "password";

export function parseLogin(form: FormData): Parsed<LoginInput, LoginField> {
  const data = {
    email: readString(form, "email").toLowerCase(),
    password: readString(form, "password", false),
  };
  const errors = compact<LoginField>({
    email: validateEmail(data.email),
    password: data.password ? undefined : "Enter your password.",
  });
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data };
}

export function parseEmailOnly(form: FormData): Parsed<{ email: string }, "email"> {
  const email = readString(form, "email").toLowerCase();
  const error = validateEmail(email);
  return error ? { ok: false, errors: { email: error } } : { ok: true, data: { email } };
}

export type NewPasswordField = "password" | "confirmPassword";

export function parseNewPassword(form: FormData): Parsed<{ password: string }, NewPasswordField> {
  const password = readString(form, "password", false);
  const confirm = readString(form, "confirmPassword", false);
  const errors = compact<NewPasswordField>({
    password: validateNewPassword(password),
    confirmPassword: confirm !== password ? "The passwords do not match." : undefined,
  });
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data: { password } };
}
