import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '보난자 온라인',
  description: '친구들과 함께하는 보난자(Bohnanza) 온라인 멀티플레이',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
