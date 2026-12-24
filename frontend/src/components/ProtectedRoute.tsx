import { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { UserRole } from '../types';

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles: UserRole[];
  redirectTo: string;
}

export function ProtectedRoute({ children, allowedRoles, redirectTo }: ProtectedRouteProps) {
  const { user, profile, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-sm text-neutral-500">
        Loading...
      </div>
    );
  }

  if (!user) {
    return <Navigate to={redirectTo} replace />;
  }

  // Fail closed when profile is missing or role is not explicitly authorised
  if (!profile) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <h1 className="font-display text-2xl font-semibold text-[#722631]">Profile Verification Required</h1>
        <p className="mt-2 text-sm text-neutral-600">
          Your account profile could not be verified. Access to this portal is blocked until your role profile is loaded.
        </p>
      </div>
    );
  }

  if (!allowedRoles.includes(profile.role)) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <h1 className="font-display text-2xl font-semibold text-[#722631]">Access Restricted</h1>
        <p className="mt-2 text-sm text-neutral-600">
          Your account role ({profile.role}) does not have permission to view this portal.
        </p>
      </div>
    );
  }

  return <>{children}</>;
}
