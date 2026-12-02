import { rm } from "node:fs/promises";

/** Clean only the temporary root created by the caller, without hiding the primary smoke failure. */
export async function cleanupSmoke(
  root,
  safe,
  label,
  remove = rm,
  report = console.error,
) {
  if (!safe) {
    report(`${label}_TEMP_RESIDUAL`);
    return false;
  }
  try {
    await remove(root, { recursive: true, force: true });
    return true;
  } catch (error) {
    const code = ["EBUSY", "EPERM", "EACCES", "ENOTEMPTY"].includes(error?.code)
      ? error.code
      : "UNKNOWN";
    report(`${label}_TEMP_RESIDUAL: ${code}`);
    return false;
  }
}
