import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf';

pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

export interface ExportData {
  linha: string;
  item: string;
  produto: string;
  quantidade: number;
  pais: string;
  fatura: string;
  validade: string;
  modelo_datacao: string;
  inkjet: boolean;
}

export interface ProcessingLog {
  type: 'info' | 'error' | 'success';
  message: string;
}

export async function processProductionPdf(
  file: File
): Promise<{ data: ExportData[]; logs: ProcessingLog[] }> {
  const logs: ProcessingLog[] = [];

  try {
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

    let fullText = '';

    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const textContent = await page.getTextContent();

      fullText += (textContent.items as any[])
        .map((i) => i.str || '')
        .join(' ') + '\n';
    }

    logs.push({
      type: 'info',
      message: `PDF carregado: ${pdf.numPages} páginas`,
    });

    const text = fullText.toUpperCase().replace(/\s+/g, ' ');
    const exportData: ExportData[] = [];

    // ===============================
    // 🔥 MAPA ITEM → PRODUTO + LINHA
    // ===============================
    const itemMap: Record<string, { produto: string; linha: string }> = {};

    const tableRegex =
      /LINHA\s+(\d{2})([A-Z])\s+\d+\s+(\d{5,8})\s+([A-Z0-9\s\-\./À-Ú]+?)(?=\s+\d+\s*[Xx]\s*\d+|\s+EXPORTA|\s+\d{3,})/g;

    let match;

    while ((match = tableRegex.exec(text)) !== null) {
      const numero = match[1];
      const tipo = match[2];
      const item = match[3];
      const produto = match[4].trim();

      const linhaConvertida = `L${tipo}${numero}`;

      itemMap[item] = {
        produto,
        linha: linhaConvertida,
      };
    }

    // ===============================
    // 🔥 PROCESSAMENTO
    // ===============================
    const blocks = text.split(/\b(L[A-Z]\d{2})\b/g);

    for (let i = 1; i < blocks.length; i += 2) {
      const linha = blocks[i];
      const content = blocks[i + 1] || '';

      let validade = 'N/A';

      const validadeMatch = content.match(
        /VALIDADE PARA TODAS AS FATURAS DA LINHA:\s*(\d+\s+MESES)/
      );

      if (validadeMatch && validadeMatch[1]) {
        validade = validadeMatch[1];
      }

      const itemMatches = Array.from(
        content.matchAll(/ITEM\s+(\d{5,7})/g)
      );

      for (const m of itemMatches) {
        const itemCode = m[1];
        const start = m.index ?? 0;

        const nextItemIndex = content.indexOf("ITEM", start + 10);

        const itemContent =
          nextItemIndex !== -1
            ? content.substring(start, nextItemIndex)
            : content.substring(start, start + 300);

        const quantidade = parseInt(
          itemContent.match(/PRODUZIR\s+(\d+)/)?.[1] ?? '0'
        );

        const fatura =
          itemContent.match(/INVOICE.*?:\s*([\w\.]+)/)?.[1] ?? 'N/A';

        const pais =
          itemContent.match(/\(([^)]+)\)/)?.[1] ?? 'N/A';

        const inkjet = /INKJET/.test(itemContent);

        // ===============================
        // 🔥 PRODUTO
        // ===============================
        let produto = "NÃO ENCONTRADO";

        const afterItem = text.split(itemCode)[1]?.slice(0, 200) || "";

        let produtoMatch = afterItem.match(
          /^([A-ZÀ-Ú0-9\s\-\./–]+?)\s+\d+[Xx]\d+\s?G/
        );

        if (!produtoMatch) {
          produtoMatch = afterItem.match(
            /^([A-ZÀ-Ú0-9\s\-\./–]+?)\s+EXPORTA(ÇÃO|CAO)/
          );
        }

        if (!produtoMatch) {
          produtoMatch = afterItem.match(
            /^([A-ZÀ-Ú0-9\s\-\./–]+)/
          );
        }

        if (produtoMatch) {
          produto = produtoMatch[1]
            .replace(/EXPORTA(ÇÃO|CAO).*$/i, "")
            .replace(/\s+/g, " ")
            .trim();
        }

        // ===============================
        // 🔥 LINHA (CORREÇÃO FINAL)
        // ===============================
        let linhaFinal = itemMap[itemCode]?.linha;

        if (!linhaFinal) {
          const beforeItem = text.split(itemCode)[0]?.slice(-120) || "";

          const linhaMatch = beforeItem.match(/LINHA\s+(\d{2})([A-Z])/);

          if (linhaMatch) {
            const numero = linhaMatch[1];
            const tipo = linhaMatch[2];
            linhaFinal = `L${tipo}${numero}`;
          }
        }

        linhaFinal = linhaFinal || linha || "N/A";

        exportData.push({
          linha: linhaFinal,
          item: itemCode,
          produto,
          quantidade,
          pais,
          fatura,
          validade,
          modelo_datacao: 'N/A',
          inkjet,
        });
      }
    }

    return { data: exportData, logs };

  } catch (error: any) {
    logs.push({
      type: 'error',
      message: error?.message || 'Erro desconhecido',
    });

    return { data: [], logs };
  }
}