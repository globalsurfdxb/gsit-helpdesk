import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SignIn } from './sign-in';

export const metadata: Metadata = { title: 'Sign in' };

export default function LoginPage() {
  // useSearchParams (the ?next= return path) needs a Suspense boundary in a static page
  return (
    <Suspense>
      <SignIn />
    </Suspense>
  );
}
