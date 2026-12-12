"use client";

/** Replaces the root layout, so it carries its own document and no app shell or stylesheet. */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          background: "Canvas",
          color: "CanvasText",
          colorScheme: "light dark",
          display: "grid",
          fontFamily: "system-ui, sans-serif",
          margin: 0,
          minHeight: "100dvh",
          placeItems: "center",
        }}
      >
        <main style={{ maxWidth: "28rem", padding: "1.5rem", textAlign: "center" }}>
          <h1 style={{ fontSize: "1.25rem" }}>Weldall could not start</h1>
          <p>
            Reload the page. If it keeps failing, an administrator can look up the reference below
            in the server logs.
          </p>
          {error.digest ? <p>Reference: {error.digest}</p> : null}
          <button
            type="button"
            onClick={reset}
            style={{
              background: "ButtonFace",
              border: "1px solid ButtonBorder",
              color: "ButtonText",
              cursor: "pointer",
              padding: "0.5rem 1rem",
            }}
          >
            Reload
          </button>
        </main>
      </body>
    </html>
  );
}
