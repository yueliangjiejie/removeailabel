// The site's own visual recipe, written by the design stage and owned by the
// site's engineer from then on. PageRenderer links it in every page's <head>.
// The page's geometry is the platform's layout kit (app/frame.css); the site's
// look is this recipe and the styles its engineer writes. Rules that fetch,
// execute or cover the page are not allowed in it.
export const recipeStyles: string = ":root{--background:#101820;--surface:#18242e;--surface-alt:#20303c;--text:#eef3f6;--text-quiet:#a9b8c2;--accent:#3fbf9f;--on-accent:#06231b;--line:#2c3a46;--radius:14px;--radius-control:8px;} body{background:var(--background);color:var(--text);font-family:'Inter',sans-serif;line-height:1.6;} h1,h2,h3{font-family:'Bricolage Grotesque',sans-serif;font-weight:600;letter-spacing:-0.01em;} .strike-field{text-decoration:line-through;text-decoration-color:var(--accent);text-decoration-thickness:2px;} a{color:var(--accent);}";
