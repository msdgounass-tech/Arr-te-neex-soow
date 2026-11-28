-- Migration 20 — Recommandation de l'analyse de sécurité Supabase : chemin de recherche figé pour deux fonctions.
alter function public.norm_code(text) set search_path = public;
alter function public.listing_hash(text, text) set search_path = public;
