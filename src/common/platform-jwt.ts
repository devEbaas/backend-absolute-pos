// Los JWT de administradores de plataforma (POST /platform-admin/login, pos-root-dashboard) se firman con un secreto
// PROPIO, distinto del de los tokens de negocio (JWT_SECRET: cajeros mobile y dashboard del dueño). Así un token de un
// espacio nunca pasa la firma del otro, aunque un guard nuevo olvide revisar los claims.
//
// Sin PLATFORM_JWT_SECRET se usa JWT_SECRET (comportamiento anterior) para que un deploy sin la variable no tumbe el
// backend. Al configurarla, los tokens de plataforma ya emitidos dejan de valer y los admins vuelven a iniciar sesión
// una vez; los de mobile y del dueño no se enteran.
export function platformJwtSecret(): string {
  const secret =
    process.env.PLATFORM_JWT_SECRET?.trim() || process.env.JWT_SECRET?.trim();
  if (!secret) {
    throw new Error('JWT_SECRET no está configurado');
  }
  return secret;
}
