
(() => {
  document.body.innerHTML = "";
  document.body.style.cssText =
    "margin:0;background:#303030;color:#ddd;font:14px Consolas,monospace";

  const btn = document.createElement("button");
  btn.textContent = "EJECUTAR";
  btn.style.cssText = `
    position:fixed;left:50%;top:50%;
    transform:translate(-50%,-50%);
    padding:14px 35px;background:#444;
    color:#eee;border:1px solid #666;
    font:14px Consolas;cursor:pointer;
  `;
  document.body.appendChild(btn);

  btn.onclick = () => {
    const popup = window.open("", "_blank",
      "width=1100,height=750,resizable=yes");

    if (!popup) {
      alert("Chrome bloqueó la ventana. Permití los popups.");
      return;
    }

    const resources = [
      ...new Map(
        performance.getEntriesByType("resource")
          .filter(r => /^(https?|blob):/.test(r.name))
          .map(r => [
            r.name,
            { url: r.name, type: r.initiatorType }
          ])
      ).values()
    ];

    const d = popup.document;
    d.open();
    d.write(`<!DOCTYPE html>
    <html>
    <head>
      <title>Site Inspector</title>
      <style>
        *{box-sizing:border-box}
        body{
          margin:0;background:#303030;color:#ddd;
          font:13px Consolas,monospace
        }
        header{
          height:45px;padding:0 14px;
          display:flex;align-items:center;gap:10px;
          background:#383838;border-bottom:1px solid #505050
        }
        button{
          background:#444;color:#ddd;
          border:1px solid #555;padding:7px 11px;
          cursor:pointer;font:12px Consolas
        }
        button:hover{background:#505050}
        button:disabled{opacity:.4;cursor:default}
        main{
          display:flex;height:calc(100vh - 45px)
        }
        aside{
          width:38%;min-width:180px;
          border-right:1px solid #505050;
          display:flex;flex-direction:column
        }
        input{
          margin:10px;padding:9px;
          background:#292929;color:white;
          border:1px solid #505050;
          font:13px Consolas
        }
        #files{overflow:auto;flex:1}
        .file{
          padding:8px 12px;cursor:pointer;
          overflow:hidden;white-space:nowrap;
          text-overflow:ellipsis
        }
        .file:hover,.active{background:#484848}
        section{
          flex:1;min-width:0;
          display:flex;flex-direction:column
        }
        #name{
          padding:12px;background:#383838;
          border-bottom:1px solid #505050;
          overflow:hidden;white-space:nowrap;
          text-overflow:ellipsis
        }
        pre{
          flex:1;overflow:auto;margin:0;padding:15px;
          white-space:pre;line-height:1.5
        }
        footer{
          padding:8px 12px;border-top:1px solid #505050;
          color:#aaa
        }
        #progress{
          height:3px;background:#222;
          display:none
        }
        #progressBar{
          height:100%;width:0%;
          background:#aaa;transition:width .15s
        }
      </style>
    </head>
    <body>
      <header>
        <b>Site Inspector</b>
        <span id="count"></span>
        <span style="flex:1"></span>
        <button id="refresh">Actualizar</button>
        <button id="download">Descargar archivo</button>
        <button id="downloadSite">Descargar sitio (.zip)</button>
        <button id="close">Cerrar</button>
      </header>
      <div id="progress"><div id="progressBar"></div></div>
      <main>
        <aside>
          <input id="search" placeholder="Buscar archivos...">
          <div id="files"></div>
        </aside>
        <section>
          <div id="name">Seleccioná un archivo</div>
          <pre id="content">Contenido del archivo...</pre>
          <footer id="status">Listo</footer>
        </section>
      </main>
    </body>
    </html>`);
    d.close();

    const $ = id => d.getElementById(id);

    let selected = null;
    let currentBlob = null;
    let currentText = "";

    // ----------------------------------------
    // UTILIDADES
    // ----------------------------------------

    function cleanURL(raw) {
      const u = new URL(raw, location.href);
      u.hash = "";
      return u.href;
    }

    function safePath(path) {
      return path
        .split("/")
        .filter(Boolean)
        .map(part =>
          decodeURIComponent(part)
            .replace(/[<>:"|?*\\]/g, "_")
            .replace(/\.$/g, "_")
        )
        .join("/");
    }

    function getPath(raw) {
      const u = new URL(raw, location.href);

      let path = decodeURIComponent(u.pathname)
        .replace(/\\/g, "/");

      if (u.origin !== location.origin) {
        path = "_external/" + u.hostname + path;
      }

      if (path.endsWith("/")) {
        path += "index.html";
      }

      if (!path || path === "/") {
        path = "/index.html";
      }

      path = safePath(path);

      // Evitar colisiones entre URLs con distintos parámetros.
      if (u.search) {
        const hash = Array.from(u.search)
          .reduce((a, c) => ((a * 31 + c.charCodeAt(0)) >>> 0), 0)
          .toString(16);

        const dot = path.lastIndexOf(".");
        if (dot > path.lastIndexOf("/")) {
          path = path.slice(0, dot) +
            "__q" + hash + path.slice(dot);
        } else {
          path += "__q" + hash;
        }
      }

      return path.replace(/^\/+/, "");
    }

    function getFilename(url) {
      try {
        const path = new URL(url).pathname;
        return decodeURIComponent(path.split("/").pop()) || "archivo";
      } catch {
        return "archivo";
      }
    }

    function updateProgress(current, total) {
      const percentage = total
        ? Math.round(current / total * 100)
        : 0;

      $("progressBar").style.width = percentage + "%";
      $("status").textContent =
        `Descargando ${current}/${total} (${percentage}%)`;
    }

    function downloadBlob(blob, filename) {
      const url = URL.createObjectURL(blob);
      const a = d.createElement("a");

      a.href = url;
      a.download = filename;

      d.body.appendChild(a);
      a.click();
      a.remove();

      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }

    // ----------------------------------------
    // LISTA DE RECURSOS
    // ----------------------------------------

    function render() {
      $("files").innerHTML = "";

      const q = $("search").value.toLowerCase();

      resources
        .filter(f => f.url.toLowerCase().includes(q))
        .forEach(file => {
          const item = d.createElement("div");

          item.className =
            "file" + (selected === file.url ? " active" : "");

          item.textContent = getFilename(file.url);
          item.title = file.url;
          item.onclick = () => load(file);

          $("files").appendChild(item);
        });

      $("count").textContent = resources.length + " recursos";
    }

    // ----------------------------------------
    // CARGAR ARCHIVO
    // ----------------------------------------

    async function load(file) {
      selected = file.url;
      currentBlob = null;
      currentText = "";

      render();

      $("name").textContent = file.url;
      $("content").textContent = "Cargando...";
      $("status").textContent = "Cargando archivo...";

      try {
        const response = await fetch(file.url);

        if (!response.ok) {
          throw Error("HTTP " + response.status);
        }

        currentBlob = await response.blob();

        const type = response.headers.get("content-type") || "";

        if (
          type.includes("text") ||
          type.includes("javascript") ||
          type.includes("json") ||
          type.includes("xml") ||
          /\.(html?|css|js|json|svg|xml|txt|md)$/i.test(file.url)
        ) {
          currentText = await currentBlob.text();
          $("content").textContent = currentText;
        } else {
          $("content").textContent =
            "[Archivo binario]\n\n" +
            "Tipo: " + (type || "Desconocido") +
            "\nTamaño: " + currentBlob.size + " bytes";
        }

        $("status").textContent =
          currentBlob.size.toLocaleString() + " bytes";

      } catch (e) {
        currentBlob = null;
        $("content").textContent =
          "No se pudo cargar.\n" + e.message;

        $("status").textContent = "Error";
      }
    }

    // ----------------------------------------
    // DESCARGAR ARCHIVO ACTUAL
    // ----------------------------------------

    $("download").onclick = () => {
      if (!currentBlob || !selected) {
        alert("Seleccioná un archivo válido primero.");
        return;
      }

      downloadBlob(currentBlob, getFilename(selected));
    };

    // ----------------------------------------
    // DESCARGAR TODO EL SITIO
    // ----------------------------------------

    async function downloadSite() {
      const button = $("downloadSite");

      button.disabled = true;
      $("progress").style.display = "block";

      let zip;

      try {
        // Cargar JSZip si todavía no está disponible.
        if (!popup.JSZip) {
          $("status").textContent = "Cargando compresor ZIP...";

          await new Promise((resolve, reject) => {
            const script = d.createElement("script");

            script.src =
              "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js";

            script.onload = resolve;
            script.onerror = () =>
              reject(Error("No se pudo cargar JSZip."));

            d.head.appendChild(script);
          });
        }

        zip = new popup.JSZip();

        // Crear un índice con las rutas originales.
        const fileMap = new Map();

        for (const file of resources) {
          const url = cleanURL(file.url);

          if (!fileMap.has(url)) {
            fileMap.set(url, {
              url,
              path: getPath(url)
            });
          }
        }

        // El HTML principal se guarda como index.html.
        const html = document.documentElement.cloneNode(true);

        // Quitar etiquetas base para evitar que las rutas
        // vuelvan a apuntar al servidor original.
        html.querySelectorAll("base").forEach(el => el.remove());

        // Eliminar elementos propios de extensiones y herramientas.
        html.querySelectorAll(
          'script[src^="chrome-extension://"],' +
          'link[href^="chrome-extension://"]'
        ).forEach(el => el.remove());

        // Agregar los recursos detectados al ZIP.
        const entries = [...fileMap.values()];

        const replacements = new Map();

        entries.forEach(entry => {
          replacements.set(
            entry.url,
            entry.path
          );
        });

        // Reemplazar URLs conocidas por rutas locales.
        function rewriteReferences(text, sourceURL) {
          let result = text;

          // Primero las URLs más largas para evitar
          // reemplazos parciales.
          const sorted = [...replacements.entries()]
            .sort((a, b) => b[0].length - a[0].length);

          for (const [url, path] of sorted) {
            const relative = path;

            result = result.split(url).join(relative);
          }

          // Adaptar rutas absolutas del mismo dominio.
          try {
            const origin = location.origin;

            result = result.split(origin + "/").join("");
          } catch {}

          return result;
        }

        // Reescribir referencias del HTML.
        const attrs = [
          "src", "href", "poster",
          "action", "data-src"
        ];

        html.querySelectorAll("*").forEach(el => {
          for (const attr of attrs) {
            if (!el.hasAttribute(attr)) continue;

            const value = el.getAttribute(attr);

            if (
              !value ||
              value.startsWith("#") ||
              value.startsWith("data:") ||
              value.startsWith("javascript:") ||
              value.startsWith("mailto:") ||
              value.startsWith("tel:")
            ) continue;

            try {
              const absolute = cleanURL(
                new URL(value, location.href).href
              );

              if (replacements.has(absolute)) {
                el.setAttribute(
                  attr,
                  replacements.get(absolute)
                );
              } else if (
                absolute.startsWith(location.origin + "/")
              ) {
                el.setAttribute(
                  attr,
                  absolute.slice(location.origin.length + 1)
                );
              }
            } catch {}
          }

          // Reescribir estilos inline.
          if (el.hasAttribute("style")) {
            el.setAttribute(
              "style",
              rewriteReferences(
                el.getAttribute("style"),
                location.href
              )
            );
          }
        });

        // Guardar HTML principal.
        zip.file(
          "index.html",
          "<!DOCTYPE html>\n" + html.outerHTML
        );

        // Descargar los recursos uno por uno.
        let completed = 0;
        let failed = 0;
        let downloaded = 0;

        updateProgress(0, entries.length);

        for (const entry of entries) {
          try {
            const response = await fetch(entry.url);

            if (!response.ok) {
              throw Error("HTTP " + response.status);
            }

            let blob = await response.blob();

            // Reescribir referencias CSS.
            if (
              /\.css(?:$|[?#])/i.test(entry.url) ||
              blob.type.includes("text/css")
            ) {
              let css = await blob.text();

              css = rewriteReferences(css, entry.url);

              blob = new Blob([css], {
                type: "text/css"
              });
            }

            // Evitar guardar una segunda copia del HTML principal.
            if (
              entry.url === cleanURL(location.href) ||
              entry.path === "index.html"
            ) {
              completed++;
              updateProgress(completed, entries.length);
              continue;
            }

            zip.file(entry.path, blob);
            downloaded++;

          } catch (e) {
            failed++;
          }

          completed++;
          updateProgress(completed, entries.length);
        }

        // Generar ZIP.
        $("status").textContent = "Comprimiendo sitio...";

        const content = await zip.generateAsync({
          type: "blob",
          compression: "DEFLATE",
          compressionOptions: {
            level: 6
          }
        }, metadata => {
          $("status").textContent =
            "Comprimiendo: " +
            Math.round(metadata.percent) + "%";
        });

        downloadBlob(content, "sitio-web.zip");

        $("status").textContent =
          `Finalizado. ${downloaded} archivos descargados, ` +
          `${failed} fallidos. ZIP: ` +
          (content.size / 1024 / 1024).toFixed(2) + " MB";

        alert(
          "Sitio exportado.\n\n" +
          "Archivos descargados: " + downloaded + "\n" +
          "Fallidos: " + failed + "\n\n" +
          "El archivo sitio-web.zip está listo."
        );

      } catch (e) {
        $("status").textContent = "Error: " + e.message;
        alert("No se pudo generar el ZIP:\n" + e.message);

      } finally {
        button.disabled = false;
      }
    }

    $("downloadSite").onclick = downloadSite;

    // ----------------------------------------
    // CONTROLES
    // ----------------------------------------

    $("search").oninput = render;

    $("refresh").onclick = () => {
      $("status").textContent =
        "Volvé a ejecutar el inspector para detectar nuevos recursos.";
    };

    $("close").onclick = () => popup.close();

    render();
  };
})();
