// An email address that may break onto a second line after its @, and not inside a word.

export function Email({ address }: { address: string }) {
  const domainStart = address.indexOf('@') + 1;
  return (
    <>
      {address.slice(0, domainStart)}
      <wbr />
      {address.slice(domainStart)}
    </>
  );
}
