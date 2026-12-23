// Pesan di error ini boleh ditampilkan ke pengguna. Error lain dibalas dengan pesan umum.
export class ClientError extends Error {
  constructor(
    message: string,
    public readonly status: 400 | 403 | 404 | 409 | 429 | 502 = 400
  ) {
    super(message);
  }
}
