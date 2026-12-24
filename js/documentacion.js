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

  const ok = await ui.modal({
    titulo: "📥 " + grupo,
    cuerpo,
    textoOk: "Descargar todo en un PDF",
    textoCancelar: "Cerrar",
    ancho: true,
    alAbrir: caja => caja.classList.add("modal-ancha")
  });
  if (ok) generarPdfGrupo(grupo, pedidos);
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

async function generarPdfGrupo(grupo, pedidos) {
  if (typeof PDFLib === "undefined") { ui.toast("Error: no se pudo cargar el generador de PDF. Recargá la app.", "error"); return; }
  const { PDFDocument, StandardFonts, rgb, PDFName, PDFNull } = PDFLib;

  const aviso = document.createElement("div");
  aviso.className = "doc-aviso";
  document.body.appendChild(aviso);
  const progreso = t => { aviso.textContent = t; };

  try {
    const filas = pedidos.map(filaListado);
    const pdf = await PDFDocument.create();
    const fuente = await pdf.embedFont(StandardFonts.Helvetica);
    const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
    const azul = rgb(7 / 255, 53 / 255, 89 / 255);
    const gris = rgb(0.4, 0.43, 0.48);
    const hoy = new Date();
    const fechaTxt = hoy.toLocaleDateString("es-AR");

    // pdf-lib (Helvetica) no tiene emojis ni algunos símbolos: se limpian.
    const limpio = s => String(s || "").normalize("NFC").replace(/[^\x20-\x7E\u00A0-\u00FF]/g, "");
    const cortar = (s, f, tam, max) => {
      s = limpio(s);
      while (s && f.widthOfTextAtSize(s, tam) > max) s = s.slice(0, -1);
      return s;
    };

    /* ---- Listado (A4 apaisado) ---- */
    const cols = [
      ["ID", 90], ["Mascota", 150], ["Plan", 110], ["Tipo", 80],
      ["Devolución cenizas", 120], ["Foto", 60], ["Video", 60], ["PDF", 100]
    ];
    const ancho = 842, alto = 595, margen = 36, filaAlto = 20;
    const enlaces = [];        // celdas "PDF" del listado
    const destinos = {};       // id pedido → primera página de su documentación
    const volver = [];         // botones "Volver al listado"
    let primeraListado = null;
    let pag, y;
    const nuevaPagina = () => {
      pag = pdf.addPage([ancho, alto]);
      if (!primeraListado) primeraListado = pag;
      pag.drawText("Somos Uno", { x: margen, y: alto - margen - 4, size: 18, font: negrita, color: azul });
      pag.drawText(limpio(grupo + " · " + fechaTxt + " · " + filas.length + " mascotas"),
        { x: margen, y: alto - margen - 24, size: 11, font: fuente, color: gris });
      y = alto - margen - 56;
      let x = margen;
      pag.drawRectangle({ x: margen - 4, y: y - 6, width: ancho - 2 * margen + 8, height: filaAlto, color: rgb(0.93, 0.95, 0.97) });
      cols.forEach(([t, w]) => { pag.drawText(limpio(t), { x, y, size: 10, font: negrita, color: azul }); x += w; });
      y -= filaAlto;
    };
    nuevaPagina();
    filas.forEach((f, i) => {
      if (y < margen + 10) nuevaPagina();
      const valores = [f.id, f.mascota, f.plan, f.tipo, f.cenizas, f.foto, f.video, ""];
      let x = margen;
      if (i % 2) pag.drawRectangle({ x: margen - 4, y: y - 6, width: ancho - 2 * margen + 8, height: filaAlto, color: rgb(0.98, 0.98, 0.99) });
      valores.forEach((v, j) => {
        const w = cols[j][1];
        if (j === 7) {
          if (f.tieneDocs) {
            // Ícono "PDF" rojo; el enlace se agrega cuando ya existe la página destino.
            pag.drawRectangle({ x, y: y - 4, width: 34, height: 15, color: rgb(0.86, 0.15, 0.15) });
            pag.drawText("PDF", { x: x + 6, y: y, size: 9, font: negrita, color: rgb(1, 1, 1) });
            pag.drawText("Ver", { x: x + 40, y, size: 9, font: fuente, color: rgb(0.86, 0.15, 0.15) });
            enlaces.push({ pagina: pag, rect: [x - 2, y - 6, x + 60, y + 13], id: f.id });
          } else {
            pag.drawText("FALTA", { x, y, size: 10, font: negrita, color: rgb(0.7, 0.14, 0.1) });
          }
          x += w;
          return;
        }
        pag.drawText(cortar(v, j === 1 ? negrita : fuente, 10, w - 8), {
          x, y, size: 10, font: j === 1 ? negrita : fuente, color: rgb(0.13, 0.15, 0.18)
        });
        x += w;
      });
      y -= filaAlto;
    });

    /* ---- Documentación de cada pedido ---- */
    const errores = [];
    for (let i = 0; i < filas.length; i++) {
      const f = filas[i];
      progreso(`Armando PDF… ${i + 1} de ${filas.length} (${f.mascota})`);
      if (!f.tieneDocs) { errores.push(f.mascota + ": falta DNI o formulario"); continue; }

      // Encabezado con los datos de la mascota sobre la primera hoja de su documentación
      const encabezado = (pagina) => {
        const { width, height } = pagina.getSize();
        pagina.drawRectangle({ x: 0, y: height - 34, width, height: 34, color: rgb(1, 1, 1), opacity: 0.92 });
        pagina.drawText(cortar(f.mascota, negrita, 14, 170), { x: 24, y: height - 23, size: 14, font: negrita, color: azul });
        pagina.drawText(cortar(`${f.id} · ${f.plan} · ${f.tipo} · Cenizas: ${f.cenizas} · Foto: ${f.foto} · Video: ${f.video}`, fuente, 9, width - 330),
          { x: 200, y: height - 22, size: 9, font: fuente, color: gris });
        // Botón "Volver al listado"
        const bx = width - 118;
        pagina.drawRectangle({ x: bx, y: height - 28, width: 100, height: 18, color: rgb(0.93, 0.95, 0.97) });
        pagina.drawText("^ Volver al listado", { x: bx + 7, y: height - 23, size: 9, font: negrita, color: azul });
        volver.push({ pagina, rect: [bx, height - 28, bx + 100, height - 10] });
        destinos[f.id] = pagina;
      };

      try {
        const docBytes = await pdfDocumentacion(f.id);
        const doc = await PDFDocument.load(docBytes);
        const paginas = await pdf.copyPages(doc, doc.getPageIndices());
        paginas.forEach((p, k) => { pdf.addPage(p); if (k === 0) encabezado(p); });
      } catch (e) {
        if (e.message === "SESION_VENCIDA") throw e;
        errores.push(f.mascota + ": " + e.message);
        const hoja = pdf.addPage([595, 842]);
        encabezado(hoja);
        hoja.drawText(limpio("No se pudo adjuntar la documentación: " + e.message).slice(0, 110),
          { x: 24, y: 780, size: 11, font: fuente, color: rgb(0.7, 0.14, 0.1) });
      }
    }

    /* ---- Enlaces internos (listado ⇄ documentos) ---- */
    const enlazar = (pagina, rect, destino) => {
      const annot = pdf.context.obj({
        Type: "Annot", Subtype: "Link", Rect: rect, Border: [0, 0, 0],
        Dest: [destino.ref, PDFName.of("XYZ"), PDFNull, PDFNull, PDFNull]
      });
      pagina.node.addAnnot(pdf.context.register(annot));
    };
    enlaces.forEach(e => { if (destinos[e.id]) enlazar(e.pagina, e.rect, destinos[e.id]); });
    volver.forEach(v => enlazar(v.pagina, v.rect, primeraListado));

    progreso("Guardando PDF…");
    const bytes = await pdf.save();
    const blob = new Blob([bytes], { type: "application/pdf" });
    const iso = hoy.getFullYear() + "-" + String(hoy.getMonth() + 1).padStart(2, "0") + "-" + String(hoy.getDate()).padStart(2, "0");
    const nombre = "Somos_Uno_" + grupo.replace(/\s+/g, "_") + "_" + iso + ".pdf";
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = nombre;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);

    const mb = (bytes.length / 1048576).toFixed(1);
    if (errores.length) ui.toast(`PDF descargado (${mb} MB). Sin documentación: ${errores.join(" · ")}`, "error");
    else ui.toast(`PDF descargado (${mb} MB): ${nombre}`);
  } catch (e) {
    if (e.message !== "SESION_VENCIDA") ui.toast("Error: no se pudo armar el PDF. " + e.message, "error");
  } finally {
    aviso.remove();
  }
}
