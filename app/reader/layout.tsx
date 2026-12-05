export default function ReaderLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-css-tags -- Keep explicit React precedence for the generated reader stylesheet. */}
      <link rel="stylesheet" href="/ar5iv.css" precedence="low" />
      {children}
    </>
  );
}
