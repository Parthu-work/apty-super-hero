/**
 * An Infor-shaped fixture for DOM Config's recorded paths: a shell page
 * whose URL is the same for every program and carries a per-load session
 * in its query, the application in an iframe, a program menu, and an
 * orders grid whose row opens the record's detail on a double-click. No
 * screen past the shell has a URL of its own. Ids `ui-id-N` change on
 * every load, so two runs of the detail give a rule to verify.
 *
 * `setRelease(true)` puts a Delete button in place of the first row's
 * content from the next load on; `counts()` reports the menu clicks, row
 * opens and deletes that reached the application.
 */
import { startServer } from "../harness.mjs";

export async function startInforShell() {
  let loads = 0;
  let release = false;
  const counts = { menu: 0, opened: 0, deleted: 0 };

  const shell = (
    session,
  ) => `<!doctype html><html lang="en"><head><title>Shell</title></head><body>
  <header id="shell-header"><h1>Business suite</h1></header>
  <iframe id="mainContent" title="Application" src="/app.html?session=${session}&csrf=${1000 + loads}" style="width: 900px; height: 600px"></iframe>
</body></html>`;

  const app = () => {
    loads += 1;
    const firstRow = release
      ? `<td role="gridcell"><button type="button" class="row-delete">Delete</button></td>`
      : `<td role="gridcell">PO 4471 Acme</td>`;
    return `<!doctype html><html lang="en"><head><title>Application</title></head><body>
  <ul class="programs">
    <li class="program" data-program="orders"><span>Orders</span></li>
    <li class="program" data-program="items"><span>Items</span></li>
  </ul>
  <input name="search" placeholder="Search">
  <main id="view"><h2>Home</h2></main>
  <script>
    const post = (path) => fetch(path, { method: "POST" }).catch(() => {});
    const view = document.getElementById("view");
    function openDetail() {
      post("/opened");
      view.innerHTML =
        '<h2>Order detail</h2><form class="detail">' +
        '<div id="ui-id-${loads}" class="field">Order</div>' +
        '<div id="ui-id-${loads + 1}" class="field">Supplier</div>' +
        '<label>Quantity <input name="qty"></label></form>';
    }
    document.querySelector('[data-program="orders"]').addEventListener("click", () => {
      post("/menu");
      view.innerHTML =
        '<h2>Orders</h2><table role="grid"><tbody>' +
        '<tr role="row" class="order-row">${firstRow.replace(/"/g, '\\"')}</tr>' +
        '<tr role="row" class="order-row"><td role="gridcell">PO 4472 Globex</td></tr>' +
        '</tbody></table>';
      for (const row of view.querySelectorAll(".order-row")) {
        row.addEventListener("dblclick", openDetail);
      }
      const remove = view.querySelector(".row-delete");
      if (remove) remove.addEventListener("click", () => post("/deleted"));
    });
  </script>
</body></html>`;
  };

  const server = await startServer((req, res) => {
    const url = new URL(req.url, "http://x");
    if (req.method === "POST") {
      const key = {
        "/menu": "menu",
        "/opened": "opened",
        "/deleted": "deleted",
      }[url.pathname];
      if (key) counts[key] += 1;
      res.writeHead(204).end();
      return;
    }
    const body =
      url.pathname === "/shell.html"
        ? shell(url.searchParams.get("session") ?? `s${Date.now()}`)
        : url.pathname === "/app.html"
          ? app()
          : null;
    if (body === null) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "content-type": "text/html" });
    res.end(body);
  });

  return {
    origin: server.origin,
    setRelease(on) {
      release = on;
    },
    counts: () => ({ ...counts }),
    close: () => server.close(),
  };
}
