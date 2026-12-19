import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react'
import {
  flexRender,
  type RowData,
} from '@tanstack/react-table'
import {
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  type LegacyColumnDef,
  useLegacyTable,
} from '@tanstack/react-table/legacy'
import { useState } from 'react'
import { SearchInput } from '@/components/shared/SearchInput'

export type DataTableColumn<TData extends RowData> = LegacyColumnDef<TData, unknown>

interface DataTableProps<TData extends RowData> {
  data: TData[]
  columns: DataTableColumn<TData>[]
  pageSize?: number
  searchPlaceholder?: string
  emptyMessage?: string
  className?: string
}

export function DataTable<TData extends RowData>({
  data,
  columns,
  pageSize = 5,
  searchPlaceholder = 'Search records...',
  emptyMessage = 'No results found.',
  className = '',
}: DataTableProps<TData>) {
  const [globalFilter, setGlobalFilter] = useState('')
  const table = useLegacyTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    state: { globalFilter },
    onGlobalFilterChange: (updater) => {
      const nextValue = typeof updater === 'function' ? updater(globalFilter) : updater
      setGlobalFilter(String(nextValue ?? ''))
    },
    initialState: { pagination: { pageIndex: 0, pageSize } },
  })

  const rows = table.getRowModel().rows
  const filteredCount = table.getFilteredRowModel().rows.length
  const pagination = table.getState().pagination
  const rangeStart = filteredCount === 0 ? 0 : pagination.pageIndex * pagination.pageSize + 1
  const rangeEnd = Math.min((pagination.pageIndex + 1) * pagination.pageSize, filteredCount)

  return (
    <div className={`space-y-4 ${className}`}>
      <SearchInput
        value={String(table.getState().globalFilter ?? '')}
        onChange={table.setGlobalFilter}
        placeholder={searchPlaceholder}
        className="sm:max-w-xs"
      />
      <div className="overflow-x-auto rounded-lg border border-border bg-card shadow-card">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="bg-muted/70 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  const sorted = header.column.getIsSorted()
                  const content = flexRender(header.column.columnDef.header, header.getContext())

                  return (
                    <th key={header.id} scope="col" className="whitespace-nowrap px-4 py-3">
                      {header.isPlaceholder ? null : header.column.getCanSort() ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className="inline-flex items-center gap-1.5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        >
                          {content}
                          {sorted === 'asc' ? (
                            <ArrowUp aria-hidden="true" className="size-3.5" />
                          ) : sorted === 'desc' ? (
                            <ArrowDown aria-hidden="true" className="size-3.5" />
                          ) : (
                            <ArrowUpDown aria-hidden="true" className="size-3.5 opacity-50" />
                          )}
                        </button>
                      ) : (
                        content
                      )}
                    </th>
                  )
                })}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-border">
            {rows.length > 0 ? (
              rows.map((row) => (
                <tr key={row.id} className="transition-colors hover:bg-muted/50">
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-4 py-3.5 text-card-foreground">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))
            ) : (
              <tr>
                <td
                  colSpan={table.getVisibleLeafColumns().length}
                  className="px-4 py-10 text-center text-sm text-muted-foreground"
                >
                  {emptyMessage}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex flex-col gap-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p>
          Showing <span className="font-medium text-foreground">{rangeStart}–{rangeEnd}</span> of{' '}
          <span className="font-medium text-foreground">{filteredCount}</span>
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => table.previousPage()}
            disabled={!table.getCanPreviousPage()}
            aria-label="Previous page"
            className="grid size-9 place-items-center rounded-md border border-border bg-card text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
          </button>
          <span className="min-w-20 text-center text-xs">
            Page {pagination.pageIndex + 1} of {Math.max(table.getPageCount(), 1)}
          </span>
          <button
            type="button"
            onClick={() => table.nextPage()}
            disabled={!table.getCanNextPage()}
            aria-label="Next page"
            className="grid size-9 place-items-center rounded-md border border-border bg-card text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronRight aria-hidden="true" className="size-4" />
          </button>
        </div>
      </div>
    </div>
  )
}
