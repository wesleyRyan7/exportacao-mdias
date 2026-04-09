import React, { useState, useMemo } from 'react';
import { 
  Upload, 
  FileText, 
  Download, 
  Search, 
  Filter, 
  CheckCircle2, 
  AlertCircle, 
  Info,
  ChevronDown,
  ChevronUp,
  X
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import { processProductionPdf, ExportData, ProcessingLog } from '@/src/lib/pdfProcessor';
import { cn } from '@/src/lib/utils';
import { Loader2 } from 'lucide-react';

interface FilterDropdownProps {
  label: string;
  options: string[];
  value: string;
  onChange: (value: string) => void;
  icon?: React.ReactNode;
}

function FilterDropdown({ label, options, value, onChange, icon }: FilterDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between px-4 py-2 bg-gray-50 border border-gray-100 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 transition-all text-left hover:bg-gray-100 active:scale-[0.98]"
      >
        <div className="flex items-center gap-2 truncate">
          {icon}
          <span className={cn("truncate", !value && "text-gray-400")}>
            {value || label}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {value && (
            <X 
              className="w-3.5 h-3.5 text-gray-400 hover:text-gray-600 cursor-pointer" 
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
            />
          )}
          <ChevronDown className={cn("w-4 h-4 text-gray-400 transition-transform duration-200", isOpen && "rotate-180")} />
        </div>
      </button>

      <AnimatePresence>
        {isOpen && (
          <>
            <div 
              className="fixed inset-0 z-20" 
              onClick={() => setIsOpen(false)} 
            />
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.15 }}
              className="absolute z-30 w-full mt-2 bg-white border border-gray-200 rounded-xl shadow-xl max-h-60 overflow-y-auto py-1"
            >
              {options.length > 0 ? (
                options.map((option) => (
                  <button
                    key={option}
                    onClick={() => {
                      onChange(option);
                      setIsOpen(false);
                    }}
                    className={cn(
                      "w-full text-left px-4 py-2 text-sm hover:bg-orange-50 transition-colors",
                      value === option ? "text-orange-600 font-semibold bg-orange-50" : "text-gray-700"
                    )}
                  >
                    {option}
                  </button>
                ))
              ) : (
                <div className="px-4 py-2 text-sm text-gray-400 italic">Nenhuma opção disponível</div>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  const [data, setData] = useState<ExportData[]>([]);
  const [logs, setLogs] = useState<ProcessingLog[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filters, setFilters] = useState({
    item: '',
    fatura: ''
  });
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [labelQuantities, setLabelQuantities] = useState<Record<string, number>>({});
  const [itemIndices, setItemIndices] = useState<Map<ExportData, number>>(new Map());
  const [showLogs, setShowLogs] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);

  // Helper to generate unique key for items using their original index in the data array
  const getItemKey = (item: ExportData) => {
    const index = itemIndices.get(item);
    return index !== undefined ? `row-${index}` : '';
  };

  const selectedItems = useMemo(() => {
    return data.filter(item => selectedKeys.has(getItemKey(item)));
  }, [data, selectedKeys, itemIndices]);

  const uniqueItems = useMemo(() => {
    // If fatura is selected, only show items that have that fatura
    const relevantData = filters.fatura 
      ? data.filter(d => d.fatura === filters.fatura)
      : data;
    const items = Array.from(new Set(relevantData.map(d => d.item))).filter(Boolean).sort();
    return items;
  }, [data, filters.fatura]);

  const uniqueFaturas = useMemo(() => {
    // If item is selected, only show faturas that have that item
    const relevantData = filters.item
      ? data.filter(d => d.item === filters.item)
      : data;
    const faturas = Array.from(new Set(relevantData.map(d => d.fatura))).filter(Boolean).sort();
    return faturas;
  }, [data, filters.item]);

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsProcessing(true);
    setLogs([{ type: 'info', message: `Starting processing: ${file.name}` }]);
    
    try {
      const result = await processProductionPdf(file);
      const newIndices = new Map<ExportData, number>();
      result.data.forEach((item, index) => {
        newIndices.set(item, index);
      });
      setData(result.data);
      setItemIndices(newIndices);
      setSelectedKeys(new Set());
      setLabelQuantities({});
      setLogs(prev => [...prev, ...result.logs]);
    } catch (error) {
      console.error(error);
      setLogs(prev => [...prev, { type: 'error', message: `Critical error: ${error instanceof Error ? error.message : String(error)}` }]);
    } finally {
      setIsProcessing(false);
    }
  };

  const filteredData = useMemo(() => {
    return data.filter(item => {
      const matchesSearch = Object.values(item).some(val => 
        String(val).toLowerCase().includes(searchTerm.toLowerCase())
      );
      const matchesItem = !filters.item || item.item === filters.item;
      const matchesFatura = !filters.fatura || item.fatura === filters.fatura;
      
      return matchesSearch && matchesItem && matchesFatura;
    });
  }, [data, searchTerm, filters]);

  const exportToExcel = async (exportData: ExportData[], filename: string) => {
    if (exportData.length === 0) return;
    setIsExportingExcel(true);
    
    // Reduced delay for better UX as requested (~150ms)
    await new Promise(resolve => setTimeout(resolve, 150));

    try {
      const formattedData = exportData.map(({ modelo_datacao, ...item }) => ({
        ...item,
        inkjet: item.inkjet ? 'SIM' : 'NÃO'
      }));
      
      const worksheet = XLSX.utils.json_to_sheet(formattedData);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Dados");
      
      XLSX.writeFile(workbook, `${filename}_${new Date().toISOString().split('T')[0]}.xlsx`);
    } catch (error) {
      console.error('Erro ao exportar Excel:', error);
    } finally {
      setIsExportingExcel(false);
    }
  };

  const exportToPdf = async (exportData: ExportData[]) => {
    if (exportData.length === 0) return;
    setIsExportingPdf(true);

    // Reduced delay for better UX as requested (~150ms)
    await new Promise(resolve => setTimeout(resolve, 150));

    try {
      const doc = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: 'a4'
      });

      let firstPage = true;

      exportData.forEach((item) => {
        const key = getItemKey(item);
        const quantity = labelQuantities[key] || 1;

        for (let i = 0; i < quantity; i++) {
          if (!firstPage) {
            doc.addPage();
          }
          firstPage = false;

          const pageWidth = doc.internal.pageSize.getWidth();
          const pageHeight = doc.internal.pageSize.getHeight();

          // Top: EXPORTAÇÃO + LINHA
          doc.setFontSize(45);
          doc.setFont('helvetica', 'bold');
          doc.text(`EXPORTAÇÃO ${item.linha}`, pageWidth / 2, 45, { align: 'center' });

          // Middle: Nº FATURA
          doc.setFontSize(28);
          doc.setFont('helvetica', 'normal');
          doc.text(`Nº FATURA: ${item.fatura}`, pageWidth / 2, 80, { align: 'center' });

          // Middle: VALIDADE
          doc.text(`VALIDADE: ${item.validade}`, pageWidth / 2, 100, { align: 'center' });

          // Bottom: PAÍS (VERY LARGE)
          doc.setFontSize(100);
          doc.setFont('helvetica', 'bold');
          doc.text(item.pais.toUpperCase(), pageWidth / 2, 170, { align: 'center' });
        }
      });

      doc.save(`etiquetas_pallet_${new Date().toISOString().split('T')[0]}.pdf`);
    } catch (error) {
      console.error('Erro ao exportar PDF:', error);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const toggleSelection = (item: ExportData) => {
    const key = getItemKey(item);
    setSelectedKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const clearSelection = () => {
    setSelectedKeys(new Set());
    setLabelQuantities({});
  };

  const removeSelection = (key: string) => {
    setSelectedKeys(prev => {
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
    setLabelQuantities(prev => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const updateLabelQuantity = (key: string, qty: number) => {
    setLabelQuantities(prev => ({
      ...prev,
      [key]: Math.max(1, qty)
    }));
  };

  const isAllSelected = useMemo(() => {
    return filteredData.length > 0 && filteredData.every(item => selectedKeys.has(getItemKey(item)));
  }, [filteredData, selectedKeys, itemIndices]);

  const toggleSelectAll = () => {
    if (isAllSelected) {
      setSelectedKeys(prev => {
        const next = new Set(prev);
        filteredData.forEach(item => next.delete(getItemKey(item)));
        return next;
      });
    } else {
      setSelectedKeys(prev => {
        const next = new Set(prev);
        filteredData.forEach(item => next.add(getItemKey(item)));
        return next;
      });
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9FA] text-[#1A1A1A] font-sans">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-6 py-4 sticky top-0 z-10 shadow-sm">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="bg-orange-500 p-2 rounded-lg">
              <FileText className="text-white w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">Processador de Exportações</h1>
              <p className="text-xs text-gray-500 uppercase tracking-wider font-semibold">Programação Industrial</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <motion.label 
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.95 }}
              className={cn(
                "flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-all cursor-pointer",
                isProcessing ? "bg-gray-100 text-gray-400 cursor-not-allowed" : "bg-orange-500 text-white hover:bg-orange-600 shadow-md hover:shadow-lg"
              )}
            >
              {isProcessing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              {isProcessing ? "Processando..." : "Importar PDF"}
              <input 
                type="file" 
                accept=".pdf" 
                className="hidden" 
                onChange={handleFileUpload}
                disabled={isProcessing}
              />
            </motion.label>
            
            {data.length > 0 && (
              <div className="flex items-center gap-2">
                <motion.button 
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.95 }}
                  disabled={selectedItems.length === 0 || isExportingExcel}
                  onClick={() => exportToExcel(selectedItems, 'selecionados')}
                  className={cn(
                    "flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-all shadow-sm",
                    (selectedItems.length === 0 || isExportingExcel)
                      ? "bg-gray-100 text-gray-400 cursor-not-allowed" 
                      : "bg-orange-500 text-white hover:bg-orange-600"
                  )}
                >
                  {isExportingExcel ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  {isExportingExcel ? "Exportando..." : `Excel Selecionados (${selectedItems.length})`}
                </motion.button>
                <motion.button 
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.95 }}
                  disabled={selectedItems.length === 0 || isExportingPdf}
                  onClick={() => exportToPdf(selectedItems)}
                  className={cn(
                    "flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-all shadow-sm",
                    (selectedItems.length === 0 || isExportingPdf)
                      ? "bg-gray-100 text-gray-400 cursor-not-allowed" 
                      : "bg-blue-600 text-white hover:bg-blue-700"
                  )}
                >
                  {isExportingPdf ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileText className="w-4 h-4" />
                  )}
                  {isExportingPdf ? "Gerando PDF..." : "Exportar PDF (Etiqueta)"}
                </motion.button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-6 space-y-6">
        {/* Logs Section */}
        {logs.length > 0 && (
          <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-sm">
            <motion.button 
              whileHover={{ backgroundColor: '#F9FAFB' }}
              whileTap={{ scale: 0.95 }}
              onClick={() => setShowLogs(!showLogs)}
              className="w-full px-6 py-3 flex items-center justify-between bg-gray-50 transition-colors"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-gray-600">
                <Info className="w-4 h-4" />
                Logs de Processamento ({logs.length})
              </div>
              {showLogs ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </motion.button>
            <AnimatePresence>
              {showLogs && (
                <motion.div 
                  initial={{ height: 0 }}
                  animate={{ height: 'auto' }}
                  exit={{ height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="p-4 max-h-40 overflow-y-auto space-y-2 bg-gray-50/50">
                    {logs.map((log, idx) => (
                      <div key={idx} className="flex items-start gap-2 text-xs">
                        {log.type === 'error' && <AlertCircle className="w-3 h-3 text-red-500 mt-0.5" />}
                        {log.type === 'success' && <CheckCircle2 className="w-3 h-3 text-green-500 mt-0.5" />}
                        {log.type === 'info' && <Info className="w-3 h-3 text-blue-500 mt-0.5" />}
                        <span className={cn(
                          log.type === 'error' ? 'text-red-600' : 
                          log.type === 'success' ? 'text-green-600' : 'text-gray-600'
                        )}>
                          {log.message}
                        </span>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {data.length > 0 ? (
          <div className="space-y-6">
            {/* Selected Items Section */}
            {selectedItems.length > 0 && (
              <motion.div 
                initial={{ opacity: 0, y: -20 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-orange-50 border border-orange-100 rounded-2xl p-6 shadow-sm"
              >
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <div className="bg-orange-500 text-white w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold">
                      {selectedItems.length}
                    </div>
                    <h3 className="font-bold text-orange-900">Itens Selecionados</h3>
                  </div>
                  <motion.button 
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={clearSelection}
                    className="text-xs font-bold text-orange-600 hover:text-orange-700 uppercase tracking-wider flex items-center gap-1"
                  >
                    <X className="w-3 h-3" />
                    Limpar Seleção
                  </motion.button>
                </div>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
                  {selectedItems.map((item) => {
                    const key = getItemKey(item);
                    const quantity = labelQuantities[key] || 1;
                    return (
                      <motion.div 
                        layout
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        key={key}
                        className="bg-white border border-orange-200 rounded-2xl p-4 flex flex-col justify-between h-[200px] shadow-sm group hover:shadow-md transition-all"
                      >
                        <div className="flex justify-between items-start mb-2">
                          <span className="text-[10px] font-bold text-orange-500 uppercase tracking-wider">{item.item}</span>
                          <span className="text-[10px] font-mono text-gray-400">Linha {item.linha}</span>
                        </div>

                        <div className="flex-1 flex flex-col justify-center">
                          <h3 className="text-sm font-bold text-gray-900 line-clamp-2 mb-2 leading-tight min-h-[2.5rem] flex items-center">
                            {item.produto}
                          </h3>
                          
                          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[10px] text-gray-500">
                            <div className="truncate">Fat: <span className="font-mono text-orange-600 font-bold">{item.fatura}</span></div>
                            <div className="truncate">Val: <span className="font-medium text-gray-700">{item.validade}</span></div>
                            <div className="truncate">Qtd: <span className="font-medium text-gray-700">{item.quantidade}</span></div>
                            <div className="truncate">País: <span className="font-medium text-gray-700">{item.pais}</span></div>
                          </div>
                        </div>
                        
                        <div className="flex items-center justify-between mt-3 pt-3 border-t border-orange-50">
                          <div className="flex items-center bg-gray-50 border border-gray-200 rounded-lg overflow-hidden transition-all hover:border-orange-300">
                            <motion.button 
                              whileTap={{ scale: 0.8 }}
                              onClick={() => updateLabelQuantity(key, quantity - 1)}
                              className="w-7 h-7 flex items-center justify-center text-gray-600 hover:bg-orange-100 hover:text-orange-600 transition-all font-bold"
                            >
                              -
                            </motion.button>
                            <input 
                              type="number" 
                              min="1"
                              value={quantity}
                              onChange={(e) => updateLabelQuantity(key, parseInt(e.target.value) || 1)}
                              className="w-8 h-7 text-center text-xs font-bold bg-transparent focus:outline-none border-none p-0"
                            />
                            <motion.button 
                              whileTap={{ scale: 0.8 }}
                              onClick={() => updateLabelQuantity(key, quantity + 1)}
                              className="w-7 h-7 flex items-center justify-center text-gray-600 hover:bg-orange-100 hover:text-orange-600 transition-all font-bold"
                            >
                              +
                            </motion.button>
                          </div>

                          <motion.button 
                            whileHover={{ scale: 1.1, backgroundColor: '#FEE2E2', color: '#EF4444' }}
                            whileTap={{ scale: 0.9 }}
                            onClick={() => removeSelection(key)}
                            className="p-1.5 rounded-lg text-gray-400 transition-colors"
                          >
                            <X className="w-4 h-4" />
                          </motion.button>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {/* Filters */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-white p-4 rounded-2xl border border-gray-200 shadow-sm">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input 
                  type="text"
                  placeholder="Busca geral..."
                  className="w-full pl-10 pr-4 py-2 bg-gray-50 border border-gray-100 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 transition-all"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>

              <FilterDropdown 
                label="Filtrar Item"
                options={uniqueItems}
                value={filters.item}
                onChange={(val) => setFilters(prev => ({ ...prev, item: val }))}
                icon={<Filter className="w-4 h-4 text-gray-400" />}
              />

              <FilterDropdown 
                label="Filtrar Fatura"
                options={uniqueFaturas}
                value={filters.fatura}
                onChange={(val) => setFilters(prev => ({ ...prev, fatura: val }))}
                icon={<FileText className="w-4 h-4 text-gray-400" />}
              />
            </div>

            {/* Table Header / Select All Toolbar */}
            <div className="flex items-center justify-between bg-white p-4 rounded-2xl border border-gray-200 shadow-sm">
              <div className="flex items-center gap-3">
                <div 
                  onClick={toggleSelectAll}
                  className={cn(
                    "w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-all cursor-pointer",
                    isAllSelected ? "bg-orange-500 border-orange-500" : "border-gray-200 bg-white hover:border-orange-300"
                  )}
                >
                  {isAllSelected && <CheckCircle2 className="w-4 h-4 text-white" />}
                </div>
                <span className="text-sm font-bold text-gray-700 uppercase tracking-wider">Selecionar Todos</span>
              </div>
              <div className="text-xs text-gray-400 font-bold uppercase tracking-widest">
                {filteredData.length} Itens Encontrados
              </div>
            </div>

            {/* Grid of Cards */}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
              {filteredData.map((item, idx) => {
                const isSelected = selectedKeys.has(getItemKey(item));
                return (
                  <motion.div 
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.01 }}
                    key={idx} 
                    onClick={() => toggleSelection(item)}
                    className={cn(
                      "bg-white border rounded-2xl p-4 flex flex-col justify-between h-[200px] shadow-sm group cursor-pointer transition-all duration-300",
                      isSelected 
                        ? "border-orange-500 bg-orange-50/30 ring-1 ring-orange-500 shadow-md" 
                        : "border-gray-200 hover:border-orange-300 hover:shadow-md"
                    )}
                  >
                    <div className="flex justify-between items-start mb-2">
                      <span className="text-[10px] font-bold text-orange-500 uppercase tracking-wider">{item.item}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono text-gray-400">Linha {item.linha}</span>
                        <div className={cn(
                          "w-5 h-5 rounded border-2 flex items-center justify-center transition-all",
                          isSelected ? "bg-orange-500 border-orange-500" : "border-gray-200 bg-white group-hover:border-orange-300"
                        )}>
                          {isSelected && <CheckCircle2 className="w-3.5 h-3.5 text-white" />}
                        </div>
                      </div>
                    </div>

                    <div className="flex-1 flex flex-col justify-center">
                      <h3 className="text-sm font-bold text-gray-900 line-clamp-2 mb-2 leading-tight min-h-[2.5rem] flex items-center">
                        {item.produto}
                      </h3>
                      
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[10px] text-gray-500">
                        <div className="truncate">Fat: <span className="font-mono text-orange-600 font-bold">{item.fatura}</span></div>
                        <div className="truncate">Val: <span className="font-medium text-gray-700">{item.validade}</span></div>
                        <div className="truncate">Qtd: <span className="font-medium text-gray-700">{item.quantidade}</span></div>
                        <div className="truncate">País: <span className="font-medium text-gray-700">{item.pais}</span></div>
                      </div>
                    </div>
                    
                    <div className="flex items-center justify-between mt-3 pt-3 border-t border-gray-50">
                      <span className={cn(
                        "px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-tighter",
                        item.inkjet ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"
                      )}>
                        {item.inkjet ? "Inkjet: Sim" : "Inkjet: Não"}
                      </span>
                      <div className="text-[9px] text-gray-300 font-bold uppercase">
                        ID: {getItemKey(item).replace('row-', '')}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>

            {filteredData.length === 0 && (
              <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center shadow-sm">
                <div className="bg-gray-50 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4">
                  <Search className="w-8 h-8 text-gray-300" />
                </div>
                <p className="text-gray-500 font-medium">Nenhum resultado encontrado para os filtros aplicados.</p>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-20 bg-white rounded-3xl border-2 border-dashed border-gray-200">
            <div className="bg-orange-50 p-6 rounded-full mb-6">
              <Upload className="w-12 h-12 text-orange-500" />
            </div>
            <h2 className="text-2xl font-bold mb-2">Nenhum arquivo processado</h2>
            <p className="text-gray-500 max-w-md text-center mb-8">
              Importe o PDF de programação de produção para extrair automaticamente as informações de exportação.
            </p>
            <label className={cn(
              "flex items-center gap-2 px-8 py-3 text-white rounded-full font-bold transition-all cursor-pointer shadow-lg shadow-orange-500/20",
              isProcessing ? "bg-gray-400 cursor-not-allowed" : "bg-orange-500 hover:bg-orange-600"
            )}>
              {isProcessing ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Upload className="w-5 h-5" />
              )}
              {isProcessing ? "Processando..." : "Selecionar Arquivo PDF"}
              <input 
                type="file" 
                accept=".pdf" 
                className="hidden" 
                onChange={handleFileUpload}
                disabled={isProcessing}
              />
            </label>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="w-full px-6 py-8 border-t border-gray-200 mt-auto">
        <div className="max-w-7xl mx-auto flex items-center justify-center text-[10px] text-gray-400 font-bold uppercase tracking-[0.2em]">
          © 2026 SISTEMA DE PROCESSAMENTO INDUSTRIAL
        </div>
      </footer>
    </div>
  );
}
