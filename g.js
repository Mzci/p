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

    const files = [...new Map(
      performance.getEntriesByType("resource")
        .filter(r => /^(https?|blob):/.test(r.name))
        .map(r => [r.name, {url:r.name,type:r.initiatorType}])
    ).values()];

    const d = popup.document;
    d.open();
    d.write(`<!DOCTYPE html><html><head><title>Site Inspector</title>
    <style>
    *{box-sizing:border-box}
    body{margin:0;background:#303030;color:#ddd;font:13px Consolas,monospace}
    header{height:45px;padding:0 14px;display:flex;align-items:center;gap:12px;background:#383838;border-bottom:1px solid #505050}
    button{background:#444;color:#ddd;border:1px solid #555;padding:6px 11px;cursor:pointer}
    button:hover{background:#505050}
    main{display:flex;height:calc(100vh - 45px)}
    aside{width:38%;min-width:180px;border-right:1px solid #505050;display:flex;flex-direction:column}
    input{margin:10px;padding:9px;background:#292929;color:white;border:1px solid #505050}
    #files{overflow:auto;flex:1}
    .file{padding:8px 12px;cursor:pointer;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
    .file:hover,.active{background:#484848}
    section{flex:1;min-width:0;display:flex;flex-direction:column}
    #name{padding:12px;background:#383838;border-bottom:1px solid #505050;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
    pre{flex:1;overflow:auto;margin:0;padding:15px;white-space:pre;line-height:1.5}
    footer{padding:8px 12px;border-top:1px solid #505050;color:#aaa}
    </style></head><body>
    <header><b>Site Inspector</b><span id="count"></span><span style="flex:1"></span>
    <button id="refresh">Actualizar</button><button id="download">Descargar</button><button id="close">Cerrar</button></header>
    <main><aside><input id="search" placeholder="Buscar archivos..."><div id="files"></div></aside>
    <section><div id="name">Seleccioná un archivo</div><pre id="content">Contenido del archivo...</pre><footer id="status">Listo</footer></section></main>
    </body></html>`);
    d.close();

    const $ = id => d.getElementById(id);
    let selected = null, currentContent = "";

    function render(){
      $("files").innerHTML="";
      const q=$("search").value.toLowerCase();
      files.filter(f=>f.url.toLowerCase().includes(q)).forEach(file=>{
        const item=d.createElement("div");
        item.className="file"+(selected===file.url?" active":"");
        item.textContent=file.url.split("/").pop()||file.url;
        item.title=file.url;
        item.onclick=()=>load(file);
        $("files").appendChild(item);
      });
      $("count").textContent=files.length+" recursos";
    }

    async function load(file){
      selected=file.url;render();
      $("name").textContent=file.url;
      $("content").textContent="Cargando...";
      try{
        const r=await fetch(file.url);
        if(!r.ok)throw Error("HTTP "+r.status);
        currentContent=await r.text();
        $("content").textContent=currentContent;
        $("status").textContent=currentContent.length+" caracteres";
      }catch(e){
        currentContent="";
        $("content").textContent="No se pudo cargar.\n"+e.message;
        $("status").textContent="Error";
      }
    }

    $("search").oninput=render;
    $("refresh").onclick=()=>{$("status").textContent="Volvé a ejecutar el inspector para detectar nuevos recursos.";};
    $("download").onclick=()=>{
      if(!currentContent)return;
      const blob=new Blob([currentContent],{type:"text/plain"});
      const url=URL.createObjectURL(blob);
      const a=d.createElement("a");
      a.href=url;
      a.download=selected.split("/").pop().split("?")[0]||"archivo.txt";
      d.body.appendChild(a);a.click();a.remove();
      URL.revokeObjectURL(url);
    };
    $("close").onclick=()=>popup.close();
    render();
  };
})();
