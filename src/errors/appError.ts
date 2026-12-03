export class AppError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }

  static badRequest(message = 'Bad request', details?: unknown) {
    return new AppError(400, message, details);
  }

  static unauthorized(message = 'Silakan login terlebih dahulu') {
    return new AppError(401, message);
  }

  static forbidden(message = 'Anda tidak memiliki akses ke resource ini') {
    return new AppError(403, message);
  }

  static notFound(message = 'Data tidak ditemukan') {
    return new AppError(404, message);
  }

  static conflict(message = 'Data sudah ada', details?: unknown) {
    return new AppError(409, message, details);
  }

  /** Resource pernah ada tapi sudah tidak berlaku, mis. link yang kedaluwarsa. */
  static gone(message = 'Data sudah tidak berlaku') {
    return new AppError(410, message);
  }

  static serviceUnavailable(message = 'Layanan sedang tidak tersedia') {
    return new AppError(503, message);
  }
}
