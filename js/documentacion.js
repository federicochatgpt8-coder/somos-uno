/**
 * Somos Uno – Video de la cremación y documentación para el crematorio.
 *
 *  1) Campo "¿El cliente pidió video del proceso?" (columna VIDEO_CREMACION,
 *     SI / NO; vacío = NO). Se muestra debajo de "Foto impresa".
 *  2) Ícono 📥 en las tarjetas "En base" y "En crematorio": muestra la lista
 *     de esos pedidos (ID, mascota, plan, tipo, devolución de cenizas, foto,
 *     video, PDF) y arma UN SOLO PDF para enviar: listado + documentación
 *     (formulario y DNI) de cada pedido.
 *  Usa generarPdfDocumentacionPedido (ya existente en SCRIPT2) y pdf-lib.
 */

const GRUPOS_DOCUMENTACION = {
  "En base": ["EN_BASE", "PENDIENTE_ENVIO_CREMATORIO"],
  "En crematorio": ["EN_TRASLADO_A_CREMATORIO", "EN_CREMATORIO", "CREMADO", "PENDIENTE_RETIRAR_CENIZAS_CREMATORIO"]
};

/* =====================================================================
 *  VIDEO DE LA CREMACIÓN
 * ===================================================================== */

function videoPedido(p) {
  return String((p && p.VIDEO_CREMACION) || "").trim().toUpperCase().replace("Í", "I") === "SI";
}

function bloqueVideoCremacion(pedido) {
  const si = videoPedido(pedido);
  return `
    <div class="bloque">
      <h3>Video de la cremación</h3>
      <div class="grid-campos">
        <div class="campo">
          <strong>¿El cliente pidió video del proceso?</strong>
          <select
            id="videoCremacionSelect"
            onchange="guardarVideoCremacion('${ui.esc(pedido.ID_PEDIDO)}', this.value, this)"
            class="select-si-no ${si ? "es-si" : "es-no"}"
          >
            <option value="NO" ${!si ? "selected" : ""}>🔴 NO</option>
            <option value="SI" ${si ? "selected" : ""}>🟢 SÍ</option>
          </select>
          <small id="estadoVideoCremacion" style="display:block;margin-top:6px;"></small>
        </div>
      </div>
    </div>`;
}

async function guardarVideoCremacion(idPedido, valor, select) {
  const v = valor === "SI" ? "SI" : "NO";
  const estado = document.getElementById("estadoVideoCremacion");
  select.disabled = true;
  if (estado) estado.textContent = "Guardando...";
  try {
    await llamarApi("actualizarDatoPedidoAdmin", [idPedido, "VIDEO_CREMACION", v]);
    const p = pedidosGlobal.find(x => x.ID_PEDIDO == idPedido);
    if (p) p.VIDEO_CREMACION = v;
    select.classList.toggle("es-si", v === "SI");
    select.classList.toggle("es-no", v !== "SI");
    if (estado) estado.textContent = "✓ Guardado";
  } catch (e) {
    if (estado) estado.textContent = "⚠ Error al guardar: " + e.message;
  } finally {
    select.disabled = false;
  }
}

/* =====================================================================
 *  LISTADO Y PDF PARA EL CREMATORIO
 * ===================================================================== */

function devuelveCenizas(p) {
  const plan = normalizarTexto(p.PLAN);
  if (/descanso/.test(plan)) return "NO";
  if (/amigo eterno|renacer/.test(plan)) return "SI";
  return "—";
}

function pedidosDeGrupo(grupo) {
  const estados = GRUPOS_DOCUMENTACION[grupo] || [];
  return pedidosGlobal
    .filter(p => estados.includes(estadoDe(p)))
    .sort((a, b) => String(a.ID_PEDIDO).localeCompare(String(b.ID_PEDIDO)));
}

function filaListado(p) {
  return {
    id: String(p.ID_PEDIDO || ""),
    mascota: String(p.NOMBRE_MASCOTA || ""),
    plan: String(p.PLAN || ""),
    tipo: String(p.TIPO_MASCOTA || ""),
    cenizas: devuelveCenizas(p),
    foto: "SI",
    video: videoPedido(p) ? "SI" : "NO",
    tieneDocs: tieneAdjuntoValido(p.ADJUNTO_DNI) && tieneAdjuntoValido(p.ADJUNTO_FORMULARIO)
  };
}

async function abrirDocumentacionGrupo(grupo, ev) {
  if (ev) { ev.stopPropagation(); ev.preventDefault(); }
  const pedidos = pedidosDeGrupo(grupo);
  if (!pedidos.length) { ui.toast("No hay pedidos " + grupo.toLowerCase() + "."); return; }

  const filas = pedidos.map(filaListado);
  const sinDocs = filas.filter(f => !f.tieneDocs).length;

  const cuerpo = `
    <p class="modal-texto">${filas.length} mascota${filas.length === 1 ? "" : "s"} ${ui.esc(grupo.toLowerCase())}.
      ${sinDocs ? `<br><strong style="color:#b42318">${sinDocs} sin DNI o formulario cargado (🔴).</strong>` : ""}</p>
    <div class="doc-tabla-scroll">
      <table class="doc-tabla">
        <thead><tr><th>ID</th><th>Mascota</th><th>Plan</th><th>Tipo</th><th>Cenizas</th><th>Foto</th><th>Video</th><th>PDF</th></tr></thead>
        <tbody>
          ${filas.map(f => `<tr>
            <td>${ui.esc(f.id)}</td>
            <td><strong>${ui.esc(f.mascota)}</strong></td>
            <td>${ui.esc(f.plan)}</td>
            <td>${ui.esc(f.tipo)}</td>
            <td>${f.cenizas}</td>
            <td>${f.foto}</td>
            <td>${f.video === "SI" ? "🎥 SI" : "NO"}</td>
            <td>${f.tieneDocs
              ? `<button class="btn-doc-pdf" onclick="descargarDocumentacionPedido('${ui.esc(f.id)}', this)">📄</button>`
              : `<span title="Falta DNI o formulario">🔴</span>`}</td>
          </tr>`).join("")}
        </tbody>
      </table>
    </div>
    <div id="docProgreso" class="doc-progreso"></div>`;

  let modo = "compartir";
  const ok = await ui.modal({
    titulo: "📥 " + grupo,
    cuerpo: cuerpo + `
      <p class="doc-alternativa">
        Se comparte la tabla y un PDF por mascota (WhatsApp, mail…).
        <button type="button" class="btn-link" id="btnPdfUnico">Prefiero un solo PDF con todo adjunto</button>
      </p>`,
    textoOk: "📲 Preparar y compartir",
    textoCancelar: "Cerrar",
    alAbrir: caja => {
      caja.classList.add("modal-ancha");
      caja.querySelector("#btnPdfUnico").onclick = () => {
        modo = "unico";
        caja.querySelector('[data-accion="ok"]').click();
      };
    }
  });
  if (ok) generarPdfGrupo(grupo, pedidos, modo);
}

/** Comparte los archivos (WhatsApp, etc.); si el equipo no puede, baja un ZIP. */
async function compartirArchivos(grupo, archivos, fechaIso) {
  const files = archivos.map(a => new File([a.bytes], a.nombre, { type: "application/pdf" }));
  const puede = navigator.canShare && navigator.canShare({ files });

  const ok = await ui.modal({
    titulo: "Listo para enviar",
    cuerpo: `<p class="modal-texto">${files.length} archivos: la tabla y ${files.length - 1} PDF por mascota.<br>
      ${puede ? "Tocá <strong>Compartir</strong> y elegí WhatsApp y el contacto." : "Este equipo no permite compartir directo: se va a descargar un ZIP con todos los archivos."}</p>`,
    textoOk: puede ? "📲 Compartir" : "⬇️ Descargar ZIP",
    textoCancelar: "Cancelar"
  });
  if (!ok) return;

  if (puede) {
    try {
      await navigator.share({ files, title: "Somos Uno · " + grupo, text: "Somos Uno · " + grupo + " · documentación" });
      return;
    } catch (e) {
      if (e.name === "AbortError") return;           // la persona cerró el menú
      ui.toast("No se pudo compartir (" + e.message + "). Bajo un ZIP.", "error");
    }
  }

  if (typeof JSZip === "undefined") {
    archivos.forEach((a, i) => setTimeout(() => descargarBytes(a.bytes, a.nombre), i * 400));
    return;
  }
  const zip = new JSZip();
  archivos.forEach(a => zip.file(a.nombre, a.bytes));
  const blob = await zip.generateAsync({ type: "uint8array" });
  descargarBytes(blob, "Somos_Uno_" + grupo.replace(/\s+/g, "_") + "_" + fechaIso + ".zip", "application/zip");
}

function descargarBytes(bytes, nombre, tipo) {
  const url = URL.createObjectURL(new Blob([bytes], { type: tipo || "application/pdf" }));
  const a = document.createElement("a");
  a.href = url; a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** Pide al servidor el PDF de un pedido (formulario + DNI) y devuelve sus bytes. */
async function pdfDocumentacion(idPedido) {
  const r = await llamarApi("generarPdfDocumentacionPedido", [idPedido]);
  if (!r || !r.base64) throw new Error("PDF vacío");
  const bin = atob(r.base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function generarPdfGrupo(grupo, pedidos, modo) {
  const compartir = modo !== "unico";
  if (typeof PDFLib === "undefined") { ui.toast("Error: no se pudo cargar el generador de PDF. Recargá la app.", "error"); return; }
  const { PDFDocument, StandardFonts, rgb, PDFName, PDFString, PDFHexString } = PDFLib;

  const aviso = document.createElement("div");
  aviso.className = "doc-aviso";
  document.body.appendChild(aviso);
  const progreso = t => { aviso.textContent = t; };

  // Helvetica no tiene emojis ni algunos símbolos: se limpian.
  const limpio = s => String(s || "").normalize("NFC").replace(/[^\x20-\x7E\u00A0-\u00FF]/g, "");
  const cortar = (s, f, tam, max) => {
    s = limpio(s);
    while (s && f.widthOfTextAtSize(s, tam) > max) s = s.slice(0, -1);
    return s;
  };
  const nombreArchivo = f =>
    (f.id + "_" + limpio(f.mascota)).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^A-Za-z0-9_\- ]/g, "").trim().replace(/\s+/g, "_") + ".pdf";

  try {
    const filas = pedidos.map(filaListado);
    const hoy = new Date();
    const fechaTxt = hoy.toLocaleDateString("es-AR");
    const azul = rgb(7 / 255, 53 / 255, 89 / 255);
    const gris = rgb(0.4, 0.43, 0.48);
    const rojo = rgb(0.86, 0.15, 0.15);

    /* ---- 1) PDF individual de cada mascota (formulario + DNI) ---- */
    const errores = [];
    const individuales = {};   // id → { nombre, bytes }
    for (let i = 0; i < filas.length; i++) {
      const f = filas[i];
      progreso(`Preparando documentación… ${i + 1} de ${filas.length} (${f.mascota})`);
      if (!f.tieneDocs) { errores.push(f.mascota + ": falta DNI o formulario"); continue; }
      try {
        const doc = await PDFDocument.load(await pdfDocumentacion(f.id));
        const neg = await doc.embedFont(StandardFonts.HelveticaBold);
        const reg = await doc.embedFont(StandardFonts.Helvetica);
        const p0 = doc.getPage(0);
        const { width, height } = p0.getSize();
        p0.drawRectangle({ x: 0, y: height - 34, width, height: 34, color: rgb(1, 1, 1), opacity: 0.92 });
        p0.drawText(cortar(f.mascota, neg, 14, 170), { x: 24, y: height - 23, size: 14, font: neg, color: azul });
        p0.drawText(cortar(`${f.id} · ${f.plan} · ${f.tipo} · Cenizas: ${f.cenizas} · Foto: ${f.foto} · Video: ${f.video}`, reg, 9, width - 220),
          { x: 200, y: height - 22, size: 9, font: reg, color: gris });
        doc.setTitle(limpio(f.mascota + " - " + f.id));
        individuales[f.id] = { nombre: nombreArchivo(f), bytes: await doc.save() };
      } catch (e) {
        if (e.message === "SESION_VENCIDA") throw e;
        errores.push(f.mascota + ": " + e.message);
      }
    }

    /* ---- 2) PDF principal: solo la tabla, con cada documentación adjunta ---- */
    progreso("Armando la tabla…");
    const pdf = await PDFDocument.create();
    pdf.setTitle(limpio("Somos Uno - " + grupo + " - " + fechaTxt));
    const fuente = await pdf.embedFont(StandardFonts.Helvetica);
    const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
    const ctx = pdf.context;

    const cols = [
      ["ID", 85], ["Mascota", 140], ["Plan", 105], ["Tipo", 75],
      ["Devolución cenizas", 115], ["Foto", 50], ["Video", 50], ["Documentación", 150]
    ];
    const ancho = 842, alto = 595, margen = 36, filaAlto = 24;
    const nombresAdjuntos = [];
    let pag, y;

    const nuevaPagina = () => {
      pag = pdf.addPage([ancho, alto]);
      pag.drawText("Somos Uno", { x: margen, y: alto - margen - 4, size: 18, font: negrita, color: azul });
      pag.drawText(limpio(grupo + " · " + fechaTxt + " · " + filas.length + " mascotas"),
        { x: margen, y: alto - margen - 24, size: 11, font: fuente, color: gris });
      pag.drawText(compartir
          ? "La documentación de cada mascota va en un PDF aparte, con el nombre indicado en la columna Documentación."
          : "Para descargar la documentación de cada mascota, tocá el clip de su fila (o abrí el panel \"Adjuntos\" del visor de PDF).",
        { x: margen, y: margen - 14, size: 8.5, font: fuente, color: gris });
      y = alto - margen - 58;
      let x = margen;
      pag.drawRectangle({ x: margen - 4, y: y - 7, width: ancho - 2 * margen + 8, height: filaAlto, color: rgb(0.93, 0.95, 0.97) });
      cols.forEach(([t, w]) => { pag.drawText(limpio(t), { x, y, size: 10, font: negrita, color: azul }); x += w; });
      y -= filaAlto;
    };

    const adjuntar = (pagina, rect, f, archivo) => {
      const stream = ctx.flateStream(archivo.bytes, {
        Type: "EmbeddedFile", Subtype: "application/pdf", Params: { Size: archivo.bytes.length }
      });
      const streamRef = ctx.register(stream);
      const spec = ctx.obj({
        Type: "Filespec",
        F: PDFString.of(archivo.nombre),
        UF: PDFHexString.fromText(archivo.nombre),
        EF: { F: streamRef, UF: streamRef },
        Desc: PDFHexString.fromText("Documentación de " + f.mascota)
      });
      const specRef = ctx.register(spec);
      const annot = ctx.obj({
        Type: "Annot", Subtype: "FileAttachment", Rect: rect, FS: specRef,
        Name: "Paperclip", F: 4, C: [0.86, 0.15, 0.15],
        Contents: PDFHexString.fromText("Documentación de " + f.mascota + " (" + archivo.nombre + ")")
      });
      pagina.node.addAnnot(ctx.register(annot));
      nombresAdjuntos.push([archivo.nombre, specRef]);
    };

    nuevaPagina();
    filas.forEach((f, i) => {
      if (y < margen + 14) nuevaPagina();
      if (i % 2) pag.drawRectangle({ x: margen - 4, y: y - 7, width: ancho - 2 * margen + 8, height: filaAlto, color: rgb(0.98, 0.98, 0.99) });
      const valores = [f.id, f.mascota, f.plan, f.tipo, f.cenizas, f.foto, f.video];
      let x = margen;
      valores.forEach((v, j) => {
        pag.drawText(cortar(v, j === 1 ? negrita : fuente, 10, cols[j][1] - 8),
          { x, y, size: 10, font: j === 1 ? negrita : fuente, color: rgb(0.13, 0.15, 0.18) });
        x += cols[j][1];
      });
      const archivo = individuales[f.id];
      if (archivo) {
        pag.drawRectangle({ x, y: y - 5, width: 30, height: 16, color: rojo });
        pag.drawText("PDF", { x: x + 5, y: y - 0.5, size: 9, font: negrita, color: rgb(1, 1, 1) });
        pag.drawText(cortar(archivo.nombre, fuente, 7.5, 110), { x: x + 36, y: y, size: 7.5, font: fuente, color: gris });
        if (!compartir) adjuntar(pag, [x - 2, y - 7, x + 32, y + 13], f, archivo);
      } else {
        pag.drawText("FALTA", { x, y, size: 10, font: negrita, color: rgb(0.7, 0.14, 0.1) });
      }
      y -= filaAlto;
    });

    // Panel "Adjuntos" del visor (lista ordenada por nombre)
    if (nombresAdjuntos.length) {
      nombresAdjuntos.sort((a, b) => a[0].localeCompare(b[0]));
      const arr = [];
      nombresAdjuntos.forEach(([n, ref]) => { arr.push(PDFHexString.fromText(n)); arr.push(ref); });
      pdf.catalog.set(PDFName.of("Names"), ctx.obj({ EmbeddedFiles: ctx.obj({ Names: arr }) }));
      pdf.catalog.set(PDFName.of("PageMode"), PDFName.of("UseAttachments"));
    }

    progreso("Guardando PDF…");
    const bytes = await pdf.save();
    const iso = hoy.getFullYear() + "-" + String(hoy.getMonth() + 1).padStart(2, "0") + "-" + String(hoy.getDate()).padStart(2, "0");
    const nombre = (compartir ? "00_Listado_" : "Somos_Uno_") + grupo.replace(/\s+/g, "_") + "_" + iso + ".pdf";

    if (compartir) {
      aviso.remove();
      if (errores.length) ui.toast("Sin documentación: " + errores.join(" · "), "error");
      const archivos = [{ nombre, bytes }].concat(
        filas.filter(f => individuales[f.id]).map(f => individuales[f.id]));
      await compartirArchivos(grupo, archivos, iso);
      return;
    }
    descargarBytes(bytes, nombre);

    const mb = (bytes.length / 1048576).toFixed(1);
    if (errores.length) ui.toast(`PDF descargado (${mb} MB). Sin documentación: ${errores.join(" · ")}`, "error");
    else ui.toast(`PDF descargado (${mb} MB): ${nombre}`);
  } catch (e) {
    if (e.message !== "SESION_VENCIDA") ui.toast("Error: no se pudo armar el PDF. " + e.message, "error");
  } finally {
    aviso.remove();
  }
}
