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
  const firstCoreRow = table.getCoreRowModel().rows[0]
  const filteredCount = table.getFilteredRowModel().rows.length
  const pagination = table.getState().pagination
  const rangeStart = filteredCount === 0 ? 0 : pagination.pageIndex * pagination.pageSize + 1
  const rangeEnd = Math.min((pagination.pageIndex + 1) * pagination.pageSize, filteredCount)

  return (
    <div className={`w1-data-table ${className}`}>
      <SearchInput
        value={String(table.getState().globalFilter ?? '')}
        onChange={table.setGlobalFilter}
        placeholder={searchPlaceholder}
        className="w1-data-table__search"
      />
      <div className="w1-data-table__scroll">
        <table className="w1-data-table__table">
          <thead>
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  const sorted = header.column.getIsSorted()
                  const content = flexRender(header.column.columnDef.header, header.getContext())
                  const numeric = firstCoreRow
                    ? typeof firstCoreRow.getValue(header.column.id) === 'number'
                    : false

                  return (
                    <th
                      key={header.id}
                      scope="col"
                      className="w1-data-table__header-cell"
                      data-numeric={numeric || undefined}
                    >
                      {header.isPlaceholder ? null : header.column.getCanSort() ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className="w1-data-table__header-sort"
                        >
                          {content}
                          {sorted === 'asc' ? (
                            <ArrowUp aria-hidden="true" className="size-4 stroke-[1.5]" />
                          ) : sorted === 'desc' ? (
                            <ArrowDown aria-hidden="true" className="size-4 stroke-[1.5]" />
                          ) : (
                            <ArrowUpDown aria-hidden="true" className="size-4 stroke-[1.5]" />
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
          <tbody>
            {rows.length > 0 ? (
              rows.map((row) => (
                <tr key={row.id} className="w1-data-table__row">
                  {row.getVisibleCells().map((cell) => (
                    <td
                      key={cell.id}
                      className="w1-data-table__cell"
                      data-numeric={typeof cell.getValue() === 'number' || undefined}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))
            ) : (
              <tr>
                <td
                  colSpan={table.getVisibleLeafColumns().length}
                  className="w1-data-table__empty"
                >
                  {emptyMessage}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="w1-data-table__pagination">
        <p>
          Showing <span>{rangeStart}–{rangeEnd}</span> of <span>{filteredCount}</span>
        </p>
        <div className="w1-data-table__pagination-controls">
          <button
            type="button"
            onClick={() => table.previousPage()}
            disabled={!table.getCanPreviousPage()}
            aria-label="Previous page"
            className="w1-data-table__page-button"
          >
            <ChevronLeft aria-hidden="true" className="size-4 stroke-[1.5]" />
          </button>
          <span className="w1-data-table__page-label">
            Page {pagination.pageIndex + 1} of {Math.max(table.getPageCount(), 1)}
          </span>
          <button
            type="button"
            onClick={() => table.nextPage()}
            disabled={!table.getCanNextPage()}
            aria-label="Next page"
            className="w1-data-table__page-button"
          >
            <ChevronRight aria-hidden="true" className="size-4 stroke-[1.5]" />
          </button>
        </div>
      </div>
    </div>
  )
}
