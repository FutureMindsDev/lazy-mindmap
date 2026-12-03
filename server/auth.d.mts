export interface FirebaseIdTokenVerifierOptions {
  jwks?: unknown;
}

export interface FirebaseIdTokenVerifier {
  verifyIdToken(idToken: string): Promise<Record<string, any>>;
}

export function createFirebaseIdTokenVerifier(
  projectId: string,
  options?: FirebaseIdTokenVerifierOptions
): FirebaseIdTokenVerifier;
