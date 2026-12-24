const mockSignInWithIdToken = jest.fn();
const mockPrompt = jest.fn();
const mockRequest = jest.fn();

jest.mock("../supabase", () => ({
  supabase: { auth: { signInWithIdToken: (credentials: unknown) => mockSignInWithIdToken(credentials) } },
}));
jest.mock("expo-crypto", () => ({
  randomUUID: () => "raw-nonce",
  digestStringAsync: async (_algorithm: string, value: string) => `hashed:${value}`,
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
}));
jest.mock("../googleCalendar", () => ({
  DISCOVERY: {},
  googleClientId: () => "id.apps.googleusercontent.com",
  googleRedirectUri: () => "app:/oauthredirect",
  signInLibraries: () => ({
    browser: { maybeCompleteAuthSession: jest.fn() },
    auth: {
      Prompt: { SelectAccount: "select_account" },
      AuthRequest: class {
        codeVerifier = "verifier";
        promptAsync = mockPrompt;
        constructor(config: unknown) {
          mockRequest(config);
        }
      },
      exchangeCodeAsync: async () => ({ idToken: "id-token", accessToken: "access-token" }),
    },
  }),
}));

import { signInWithGoogle } from "../googleSignIn";

beforeEach(() => jest.clearAllMocks());

describe("signInWithGoogle", () => {
  it("sends Google the hashed nonce and Supabase the original", async () => {
    mockPrompt.mockResolvedValue({ type: "success", params: { code: "code" } });
    mockSignInWithIdToken.mockResolvedValue({ error: null });

    expect(await signInWithGoogle()).toBeNull();
    expect(mockRequest.mock.calls[0][0].extraParams).toEqual({ nonce: "hashed:raw-nonce" });
    expect(mockSignInWithIdToken).toHaveBeenCalledWith({
      provider: "google",
      token: "id-token",
      access_token: "access-token",
      nonce: "raw-nonce",
    });
  });

  it("says nothing when the user backs out", async () => {
    mockPrompt.mockResolvedValue({ type: "cancel" });
    expect(await signInWithGoogle()).toBeNull();
    expect(mockSignInWithIdToken).not.toHaveBeenCalled();
  });

  it("passes on what Supabase says went wrong", async () => {
    mockPrompt.mockResolvedValue({ type: "success", params: { code: "code" } });
    mockSignInWithIdToken.mockResolvedValue({ error: { message: "Provider is not enabled" } });
    expect(await signInWithGoogle()).toBe("Provider is not enabled");
  });
});
