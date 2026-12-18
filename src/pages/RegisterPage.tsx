// Register is no longer a separate page — Google sign-in handles both
// new user sign-up and existing user sign-in automatically.
// This file redirects to /login so any old links still work.
import { Navigate } from 'react-router-dom'

export function RegisterPage() {
  return <Navigate to="/login" replace />
}
