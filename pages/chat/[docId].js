// Old single-document chat links (/chat/<id>) still work: redirect to /chat?files=<id>.
export async function getServerSideProps({ params }) {
  return { redirect: { destination: `/chat?files=${encodeURIComponent(params.docId)}`, permanent: false } };
}

export default function LegacyChatRedirect() {
  return null;
}
