"use client";

import { RotateCcw, Search, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils/cn";

type CharacterListToolbarProps = {
  search: string;
  onSearchChange: (value: string) => void;
  statusFilter: "all" | "published" | "draft";
  onStatusFilterChange: (value: "all" | "published" | "draft") => void;
  eraFilter: string;
  onEraFilterChange: (value: string) => void;
  showTrash: boolean;
  trashCount: number;
  onToggleTrash: () => void;
  onCreate: () => void;
  /** The list header shows the actions next to the title and the filters on their own row. */
  part?: "all" | "filters" | "actions";
};

export function CharacterListToolbar({
  search,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  eraFilter,
  onEraFilterChange,
  showTrash,
  trashCount,
  onToggleTrash,
  onCreate,
  part = "all",
}: CharacterListToolbarProps) {
  const filters = part !== "actions";
  const actions = part !== "filters";
  return (
    <div
      className={cn(
        "flex flex-col sm:flex-row gap-2 sm:items-center",
        part === "filters" ? "w-full sm:flex-wrap" : "w-full sm:w-auto",
      )}
    >
      {filters && (
        <>
          <div
            className={cn(
              "relative w-full",
              part === "filters"
                ? "sm:min-w-[260px] sm:flex-1"
                : "sm:w-[300px]",
            )}
          >
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-content-subtle" />
            <Input
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Tìm theo tên, chức vị..."
              className="pl-10 h-10 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-elevated)]"
            />
          </div>

          <Select
            value={statusFilter}
            onValueChange={(value) =>
              onStatusFilterChange(value as typeof statusFilter)
            }
          >
            <SelectTrigger className="h-10 w-full rounded-sm sm:w-[150px]">
              <SelectValue placeholder="Trạng thái" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tất cả</SelectItem>
              <SelectItem value="published">Đã xuất bản</SelectItem>
              <SelectItem value="draft">Chưa xuất bản</SelectItem>
            </SelectContent>
          </Select>

          <Select value={eraFilter} onValueChange={onEraFilterChange}>
            <SelectTrigger className="h-10 w-full rounded-sm sm:w-[150px]">
              <SelectValue placeholder="Thời đại" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Mọi thời đại</SelectItem>
              <SelectItem value="Cổ đại">Cổ đại</SelectItem>
              <SelectItem value="Trung đại">Trung đại</SelectItem>
              <SelectItem value="Cận đại">Cận đại</SelectItem>
              <SelectItem value="Hiện đại">Hiện đại</SelectItem>
            </SelectContent>
          </Select>
        </>
      )}

      {actions && (
        <>
          <Button
            variant="outline"
            className={cn(
              "h-10 rounded-sm px-4 font-semibold",
              showTrash
                ? "border-accent-danger text-accent-danger bg-accent-danger/8"
                : "border-card-border text-content-heading",
            )}
            onClick={onToggleTrash}
          >
            {showTrash ? (
              <>
                <RotateCcw className="h-4 w-4 mr-1.5" />
                Danh sách
              </>
            ) : (
              <>
                <Trash2 className="h-4 w-4 mr-1.5" />
                Thùng rác {trashCount > 0 && `(${trashCount})`}
              </>
            )}
          </Button>

          {!showTrash && (
            <Button
              className="h-10 rounded-sm px-4 font-semibold border-0 bg-[var(--accent-gold)] text-white hover:bg-[var(--accent-bronze)] transition-all duration-200 active:translate-y-0 cursor-pointer"
              onClick={onCreate}
            >
              <Plus className="h-4 w-4 mr-1.5" />
              Tạo nhân vật
            </Button>
          )}
        </>
      )}
    </div>
  );
}
