'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Center, Loader } from '@mantine/core';

export default function Home() {
  const router = useRouter();

  useEffect(() => {
    // TODO: Implement actual authentication check
    const isAuthenticated = true;

    if (isAuthenticated) {
      router.push('/votes');
    } else {
      router.push('/login');
    }
  }, [router]);

  return (
    <Center style={{ minHeight: '100vh' }}>
      <Loader size="lg" />
    </Center>
  );
}
