import * as XLSX from 'xlsx';
import { ExportData } from './pdfProcessor';

export function exportToExcel(data: ExportData[]) {
  // 1. Criamos o cabeçalho baseado na "Primeira Via" do seu modelo
  const worksheetData = data.map(item => ({
    "LINHA": item.linha,
    "ITEM": item.item,
    "PRODUTO/DESCRIÇÃO": item.produto,
    "QUANTIDADE": item.quantidade,
    "PAÍS DESTINO": item.pais,
    "FATURA": item.fatura,
    "VALIDADE": item.validade,
    "MODELO DATAÇÃO": item.modelo_datacao,
    "INKJET": item.inkjet ? "SIM" : "NÃO"
  }));

  // 2. Criamos a planilha (Worksheet)
  const worksheet = XLSX.utils.json_to_sheet(worksheetData);

  // 3. Ajustamos a largura das colunas para ficar "parecido" com o modelo
  const columnWidths = [
    { wch: 10 }, // Linha
    { wch: 10 }, // Item
    { wch: 40 }, // Produto (mais largo)
    { wch: 15 }, // Quantidade
    { wch: 20 }, // País
    { wch: 15 }, // Fatura
    { wch: 15 }, // Validade
    { wch: 25 }, // Modelo
    { wch: 10 }, // Inkjet
  ];
  worksheet['!cols'] = columnWidths;

  // 4. Criamos o livro (Workbook) e salvamos
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Exportação");

  // Gera o arquivo e inicia o download
  XLSX.writeFile(workbook, `Exportacao_${new Date().getTime()}.xlsx`);
}