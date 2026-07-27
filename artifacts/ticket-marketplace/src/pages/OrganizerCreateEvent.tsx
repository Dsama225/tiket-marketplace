import { useState } from "react";
import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ImageIcon } from "lucide-react";
import { EventImageField } from "@/components/organizer/EventImageField";
import { motion } from "framer-motion";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { OrganizerAuthGate } from "@/components/layout/OrganizerAuthGate";
import { OrganizerLayout } from "@/components/layout/OrganizerLayout";

import { EVENT_CATEGORIES, categoryLabel } from "@/lib/labels";
const CITIES = ["Abidjan", "Yamoussoukro", "Bouaké", "San-Pédro", "Daloa", "Korhogo", "Man", "Divo"];
const CURRENCIES = ["XOF", "EUR", "USD"];

interface FormData {
  title: string;
  description: string;
  category: string;
  city: string;
  venue: string;
  address: string;
  date: string;
  endDate: string;
  imageUrl: string;
  currency: string;
  minPrice: string;
  totalSeats: string;
  requireIdCheck: boolean;
}

export default function OrganizerCreateEvent() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [isUploadingImage, setIsUploadingImage] = useState(false);

  const [form, setForm] = useState<FormData>({
    title: "",
    description: "",
    category: "",
    city: "",
    venue: "",
    address: "",
    date: "",
    endDate: "",
    imageUrl: "",
    currency: "XOF",
    minPrice: "",
    totalSeats: "",
    requireIdCheck: false,
  });

  const set = (key: keyof FormData) => (value: string) => setForm((prev) => ({ ...prev, [key]: value }));

  const mutation = useMutation({
    mutationFn: (data: typeof form) =>
      customFetch("/api/organizer/events", {
        method: "POST",
        body: JSON.stringify({
          ...data,
          minPrice: data.minPrice ? Number(data.minPrice) : undefined,
          totalSeats: data.totalSeats ? Number(data.totalSeats) : undefined,
          requireIdCheck: Boolean(data.requireIdCheck),
        }),
        headers: { "Content-Type": "application/json" },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["organizer"] });
      toast({ title: "Événement créé !", description: "Votre événement a été publié avec succès." });
      navigate("/organizer/events");
    },
    onError: () => {
      toast({ title: "Erreur", description: "Impossible de créer l'événement.", variant: "destructive" });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title || !form.description || !form.category || !form.city || !form.venue || !form.date || !form.imageUrl || !form.minPrice) {
      toast({ title: "Champs manquants", description: "Veuillez remplir tous les champs obligatoires.", variant: "destructive" });
      return;
    }
    mutation.mutate(form);
  };

  const inputClass =
    "glass-input rounded-xl border-white/15 focus:border-[#FF6B00]/60 bg-white/5 text-white placeholder:text-white/35 h-11 w-full min-w-0 max-w-full";
  const labelClass = "text-[#A0A0A0] text-sm font-medium";

  return (
    <OrganizerAuthGate message="Connectez-vous pour créer un événement.">
      <OrganizerLayout
        title="Créer un événement"
        subtitle="Remplissez les informations de votre événement"
      >
        <motion.form
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15, duration: 0.55 }}
          onSubmit={handleSubmit}
          className="space-y-6 min-w-0 max-w-full"
        >
          {/* Preview card */}
          {form.imageUrl && (
            <div className="glass rounded-2xl overflow-hidden flex items-center gap-4 p-4 min-w-0">
              <img src={form.imageUrl} alt="Aperçu" className="w-20 h-20 rounded-xl object-cover shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-white font-semibold line-clamp-2 break-words">
                  {form.title || "Titre de l'événement"}
                </p>
                <p className="text-[#A0A0A0] text-sm truncate">
                  {form.city || "Ville"} • {form.category ? categoryLabel(form.category) : "Catégorie"}
                </p>
                {form.date && <p className="text-orange-400 text-xs mt-1">{new Date(form.date).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}</p>}
              </div>
            </div>
          )}

          {/* Section: Informations générales */}
          <div className="glass rounded-2xl p-4 md:p-6 space-y-5 min-w-0 overflow-hidden">
            <h2 className="text-white font-semibold text-base border-b border-white/10 pb-3">Informations générales</h2>
            <div>
              <Label className={labelClass}>Titre de l'événement *</Label>
              <Input value={form.title} onChange={(e) => set("title")(e.target.value)} placeholder="ex: MASA Festival 2026" className={`${inputClass} mt-1.5`} required />
            </div>
            <div>
              <Label className={labelClass}>Description *</Label>
              <Textarea
                value={form.description}
                onChange={(e) => set("description")(e.target.value)}
                placeholder="Décrivez votre événement..."
                className="glass-input rounded-xl border-white/15 bg-white/5 text-white placeholder:text-white/35 mt-1.5 min-h-[100px]"
                required
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="min-w-0">
                <Label className={labelClass}>Catégorie *</Label>
                <Select value={form.category} onValueChange={set("category")} required>
                  <SelectTrigger className={`${inputClass} mt-1.5`}>
                    <SelectValue placeholder="Choisir..." />
                  </SelectTrigger>
                  <SelectContent>
                    {EVENT_CATEGORIES.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0">
                <Label className={labelClass}>Devise</Label>
                <Select value={form.currency} onValueChange={set("currency")}>
                  <SelectTrigger className={`${inputClass} mt-1.5`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CURRENCIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* Section: Lieu */}
          <div className="glass rounded-2xl p-4 md:p-6 space-y-5 min-w-0 overflow-hidden">
            <h2 className="text-white font-semibold text-base border-b border-white/10 pb-3">Lieu</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="min-w-0">
                <Label className={labelClass}>Ville *</Label>
                <Select value={form.city} onValueChange={set("city")} required>
                  <SelectTrigger className={`${inputClass} mt-1.5`}>
                    <SelectValue placeholder="Choisir..." />
                  </SelectTrigger>
                  <SelectContent>
                    {CITIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0">
                <Label className={labelClass}>Salle / Lieu *</Label>
                <Input value={form.venue} onChange={(e) => set("venue")(e.target.value)} placeholder="ex: Palais des Sports" className={`${inputClass} mt-1.5`} required />
              </div>
            </div>
            <div>
              <Label className={labelClass}>Adresse complète</Label>
              <Input value={form.address} onChange={(e) => set("address")(e.target.value)} placeholder="ex: Av. Houphouët-Boigny, Abidjan" className={`${inputClass} mt-1.5`} />
            </div>
          </div>

          {/* Section: Date */}
          <div className="glass rounded-2xl p-4 md:p-6 space-y-5 min-w-0 overflow-hidden">
            <h2 className="text-white font-semibold text-base border-b border-white/10 pb-3">Date et heure</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="min-w-0">
                <Label className={labelClass}>Date de début *</Label>
                <Input
                  type="datetime-local"
                  value={form.date}
                  onChange={(e) => set("date")(e.target.value)}
                  className={`${inputClass} mt-1.5 w-full max-w-full`}
                  required
                />
              </div>
              <div className="min-w-0">
                <Label className={labelClass}>Date de fin</Label>
                <Input
                  type="datetime-local"
                  value={form.endDate}
                  onChange={(e) => set("endDate")(e.target.value)}
                  className={`${inputClass} mt-1.5 w-full max-w-full`}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label className={labelClass}>Prix du billet *</Label>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  value={form.minPrice}
                  onChange={(e) => set("minPrice")(e.target.value)}
                  placeholder="ex: 5000"
                  className={`${inputClass} mt-1.5`}
                  required
                />
              </div>
              <div>
                <Label className={labelClass}>Nombre de places total (optionnel)</Label>
                <Input type="number" min="1" value={form.totalSeats} onChange={(e) => set("totalSeats")(e.target.value)} placeholder="ex: 500" className={`${inputClass} mt-1.5`} />
              </div>
            </div>
            <label className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 cursor-pointer">
              <input
                type="checkbox"
                className="mt-1 accent-[#FF6B00]"
                checked={form.requireIdCheck}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, requireIdCheck: e.target.checked }))
                }
              />
              <span>
                <span className="text-white text-sm font-medium block">
                  Exiger une pièce d&apos;identité à l&apos;entrée
                </span>
                <span className="text-white/45 text-xs leading-relaxed">
                  Lors du scan, l&apos;agent devra vérifier le nom du titulaire avec une pièce
                  d&apos;identité.
                </span>
              </span>
            </label>
          </div>

          {/* Section: Image */}
          <div className="glass rounded-2xl p-4 md:p-6 space-y-4 min-w-0 overflow-hidden">
            <h2 className="text-white font-semibold text-base border-b border-white/10 pb-3">
              <ImageIcon className="inline w-4 h-4 mr-2 text-[#FF6B00]" />
              Image de l&apos;événement *
            </h2>
            <EventImageField
              imageUrl={form.imageUrl}
              onImageUrlChange={set("imageUrl")}
              onUploadingChange={setIsUploadingImage}
              inputClass={inputClass}
              labelClass={labelClass}
            />
          </div>

          {/* Submit */}
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              asChild
              className="glass border-white/15 text-white hover:bg-white/10 rounded-xl w-full sm:flex-1"
            >
              <Link href="/organizer">Annuler</Link>
            </Button>
            <Button
              type="submit"
              variant="accent"
              disabled={mutation.isPending || isUploadingImage}
              className="rounded-xl w-full sm:flex-1 shadow-lg font-semibold"
            >
              {mutation.isPending ? "Création..." : "Publier l'événement"}
            </Button>
          </div>
        </motion.form>
      </OrganizerLayout>
    </OrganizerAuthGate>
  );
}
