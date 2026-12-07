/** Which of a protected file's two passwords a given password is. */
export enum PasswordRole {
  /** Opens the file, subject to its permissions. */
  User = 'user',
  /** Opens the file with every right, including removing its protection. */
  Owner = 'owner',
}
