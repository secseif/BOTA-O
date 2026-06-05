import NextAuth from "next-auth"
import { authConfig } from "./lib/auth.config"

export const { auth } = NextAuth(authConfig)

export default auth((req) => {
  const isLoggedIn = !!req.auth
  const { nextUrl } = req

  const isAuthRoute =
    nextUrl.pathname.startsWith('/login') ||
    nextUrl.pathname.startsWith('/register') ||
    nextUrl.pathname.startsWith('/esqueci-senha') ||
    nextUrl.pathname.startsWith('/redefinir-senha')

  const isApiRoute = nextUrl.pathname.startsWith('/api')

  if (isAuthRoute) {
    if (isLoggedIn) {
      return Response.redirect(new URL('/', nextUrl))
    }
    return null
  }

  if (!isLoggedIn && !isApiRoute) {
    return Response.redirect(new URL('/login', nextUrl))
  }

  return null
})

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
