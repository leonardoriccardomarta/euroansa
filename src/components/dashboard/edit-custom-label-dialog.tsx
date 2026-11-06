"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Tag } from "lucide-react";
import { updateDocumentCustomLabelAction } from "@/actions/files";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export function EditCustomLabelDialog({
  documentId,
  currentLabel,
  buttonLabel = "Modifica etichetta",
  onLabelUpdated,
}: {
  documentId: string;
  currentLabel: string;
  buttonLabel?: string;
  onLabelUpdated?: (newLabel: string, newFileName?: string) => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [label, setLabel] = useState(currentLabel);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-8 gap-1 text-xs"
        onClick={() => {
          setLabel(currentLabel);
          setOpen(true);
        }}
      >
        <Tag className="h-3 w-3" />
        {buttonLabel}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Modifica etichetta documento</DialogTitle>
            <DialogDescription>
              Assegna liberamente una descrizione o etichetta personalizzata per questo
              file (es. &quot;Perizia Giurata&quot;, &quot;Atto Notarile&quot;, &quot;Delega&quot;).
              Il file verrà automaticamente rinominato con il prefisso bloccato del cliente.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="doc-custom-label">Etichetta documento</Label>
            <Input
              id="doc-custom-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Es. Atto Provenienza, Perizia, Delega..."
              className="h-10"
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              Annulla
            </Button>
            <Button
              type="button"
              className="bg-primary-600 hover:bg-primary-700"
              disabled={pending || !label.trim()}
              onClick={() => {
                const target = label.trim();
                if (!target) return;
                if (onLabelUpdated) {
                  onLabelUpdated(target);
                }
                startTransition(async () => {
                  const res = await updateDocumentCustomLabelAction(
                    documentId,
                    target,
                  );
                  if (res && "error" in res && res.error) {
                    if (onLabelUpdated) onLabelUpdated(currentLabel);
                    toast.error(res.error);
                    return;
                  }
                  toast.success(
                    res.renamedFileName
                      ? `Etichetta salvata · ${res.renamedFileName}`
                      : "Etichetta salvata",
                  );
                  if (onLabelUpdated && res.renamedFileName) {
                    onLabelUpdated(target, res.renamedFileName);
                  }
                  setOpen(false);
                  if (!onLabelUpdated) {
                    router.refresh();
                  }
                });
              }}
            >
              {pending ? "Salvataggio..." : "Salva etichetta"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
