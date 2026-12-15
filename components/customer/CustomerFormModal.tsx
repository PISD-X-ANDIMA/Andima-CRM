"use client";

import React, { useState, useCallback } from "react";
import { X, Building2, User, MapPin, Loader2, AlertCircle } from "lucide-react";
import { CreateCustomerInput, CustomerListItem, ApiResponse } from "@/types/customer";
import { getNationalPhoneNumber, getPhoneCountry, isValidPicPhoneNumber, PHONE_COUNTRIES, toInternationalPhoneNumber, type PhoneCountryCode } from "@/lib/validation/pic-phone";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { CustomSelect } from "@/components/ui/CustomSelect";

interface CustomerFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (companyId: string) => void;
  customer?: CustomerListItem | null;
}

interface FormErrors {
  company_name?: string;
  address?: string;
  pic_full_name?: string;
  pic_phone_number?: string;
  general?: string;
}

const INITIAL_FORM: CreateCustomerInput = {
  company_name: "",
  address: "",
  pic_full_name: "",
  pic_phone_number: "",
};

function validate(
  data: CreateCustomerInput,
  t: (key: string, fallback?: string, params?: Record<string, string | number>) => string
): FormErrors {
  const errors: FormErrors = {};
  if (!data.company_name.trim()) errors.company_name = t("customer.companyNameRequired", "Company name is required");
  if (!data.address.trim()) errors.address = t("customer.addressRequired", "Address is required");
  if (!data.pic_full_name.trim()) errors.pic_full_name = t("customer.picNameRequired", "PIC name is required");
  else if (/[0-9]/.test(data.pic_full_name)) errors.pic_full_name = t("customer.picNameNoNumbers", "Full name cannot contain numbers");
  else if (!/^[a-zA-Z\s]+$/.test(data.pic_full_name.trim())) errors.pic_full_name = t("customer.picNameLettersOnly", "Full name must contain letters and spaces only");
  if (!data.pic_phone_number.trim()) errors.pic_phone_number = t("customer.picPhoneRequired", "PIC phone number is required");
  else if (!isValidPicPhoneNumber(data.pic_phone_number)) errors.pic_phone_number = t("customer.picPhoneInvalid", "Use a number beginning with 0 or +62, followed by digits");
  return errors;
}

export function CustomerFormModal({ isOpen, onClose, onSuccess, customer }: CustomerFormModalProps) {
  const { t } = useLanguage();
  const [form, setForm] = useState<CreateCustomerInput>(INITIAL_FORM);
  const phoneCountry = getPhoneCountry(form.pic_phone_number).code;
  const nationalPhone = getNationalPhoneNumber(form.pic_phone_number, phoneCountry);
  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  React.useEffect(() => {
    if (!isOpen) return;
    const savedPhone = customer?.primaryPic?.phoneNumber || "";
    setForm(customer ? {
      company_name: customer.companyName,
      address: customer.address || "",
      pic_full_name: customer.primaryPic?.fullName || "",
      pic_phone_number: savedPhone,
    } : INITIAL_FORM);
    setErrors({});
  }, [customer, isOpen]);

  const handleChange = useCallback(
    (field: keyof CreateCustomerInput, value: string) => {
      setForm((prev) => ({ ...prev, [field]: value }));
      setErrors((prev) => ({ ...prev, [field]: undefined, general: undefined }));
    },
    []
  );

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const validationErrors = validate(form, t);
      if (Object.keys(validationErrors).length > 0) {
        setErrors(validationErrors);
        return;
      }

      setIsSubmitting(true);
      setErrors({});

      try {
        const res = await fetch(customer ? `/api/v1/customers/${customer.id}` : "/api/v1/customers", {
          method: customer ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(customer ? form : {
            company_name: form.company_name,
            address: form.address,
            pic_name: form.pic_full_name,
            pic_number: form.pic_phone_number,
          }),
        });

        const json: ApiResponse<{ companyId?: string }> = await res.json();

        if (!json.success) {
          if (json.code === "DUPLICATE_001" || json.code === "CUSTOMER_003") {
            setErrors({ company_name: json.message || "This company is already registered" });
          } else if (json.code === "CUSTOMER_002") {
            setErrors({ pic_phone_number: json.message || "Enter a valid PIC phone number" });
          } else {
            setErrors({ general: json.message || "Failed to save the customer" });
          }
          return;
        }

        setForm(INITIAL_FORM);
        onSuccess(json.data.companyId || customer!.id);
      } catch {
        setErrors({ general: "A connection error occurred. Please try again." });
      } finally {
        setIsSubmitting(false);
      }
    },
    [form, onSuccess, customer]
  );

  const handleClose = useCallback(() => {
    if (!isSubmitting) {
      setForm(INITIAL_FORM);
      setErrors({});
      onClose();
    }
  }, [isSubmitting, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      aria-modal="true"
      role="dialog"
      aria-labelledby="customer-modal-title"
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
        onClick={handleClose}
      />

      {/* Modal */}
      <div className="relative z-10 w-full max-w-xl mx-4 bg-white rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <Building2 className="w-4 h-4" />
            </div>
            <h2 id="customer-modal-title" className="text-base font-semibold text-slate-900">
              {customer ? t("companyList.editCompany", "Edit Company") : t("companyList.addCompany", "Add Company")}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors disabled:opacity-50"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} noValidate>
          <div className="px-6 py-5 space-y-5 max-h-[70vh] overflow-y-auto">
            {/* General Error */}
            {errors.general && (
              <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errors.general}</span>
              </div>
            )}

            {/* Company section */}
            <div>
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-3">
                {t("companyList.companyInformation", "Company Information")}
              </p>
              <div className="space-y-3">
                {/* Company Name */}
                <div>
                  <label
                    htmlFor="field-company_name"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    {t("customer.companyName", "Company Name")} <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <Building2 className="w-4 h-4" />
                    </div>
                    <input
                      id="field-company_name"
                      type="text"
                      maxLength={80}
                      value={form.company_name}
                      onChange={(e) => handleChange("company_name", e.target.value)}
                      placeholder={t("customer.companyNamePlaceholder", "Example Company, Inc.")}
                      className={`w-full pl-9 pr-4 py-2.5 border rounded-lg text-sm transition-all focus:outline-none focus:ring-2 ${
                        errors.company_name
                          ? "border-red-300 focus:border-red-400 focus:ring-red-500/20"
                          : "border-slate-200 focus:border-blue-400 focus:ring-blue-500/20"
                      }`}
                    />
                  </div>
                  <p className="mt-1 text-right text-[11px] text-slate-400">{form.company_name.length}/80</p>
                  {errors.company_name && (
                    <p className="mt-1.5 text-[11px] text-red-600">{errors.company_name}</p>
                  )}
                </div>

              </div>
            </div>

            {/* Divider */}
            <div className="border-t border-slate-100" />

            {/* Section: PIC */}
            <div>
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-3">
                {t("customer.picInfo", "Company PIC")}
              </p>
              <div className="space-y-3">
                {/* PIC Name */}
                <div>
                  <label
                    htmlFor="field-pic_full_name"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    {t("customer.picName", "PIC Name")} <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <User className="w-4 h-4" />
                    </div>
                    <input
                      id="field-pic_full_name"
                      type="text"
                      maxLength={60}
                      value={form.pic_full_name}
                      onKeyDown={(e) => {
                        if (/^[0-9]$/.test(e.key)) {
                          e.preventDefault();
                          setErrors((prev) => ({ ...prev, pic_full_name: t("customer.picNameNoNumbers", "Full name cannot contain numbers") }));
                        }
                      }}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (/[0-9]/.test(raw)) {
                          setErrors((prev) => ({ ...prev, pic_full_name: t("customer.picNameNoNumbers", "Full name cannot contain numbers") }));
                        }
                        handleChange("pic_full_name", raw.replace(/[^a-zA-Z\s]/g, ""));
                      }}
                      placeholder={t("customer.picNamePlaceholder", "Full name")}
                      className={`w-full pl-9 pr-4 py-2.5 border rounded-lg text-sm transition-all focus:outline-none focus:ring-2 ${
                        errors.pic_full_name
                          ? "border-red-300 focus:border-red-400 focus:ring-red-500/20"
                          : "border-slate-200 focus:border-blue-400 focus:ring-blue-500/20"
                      }`}
                    />
                  </div>
                  <p className="mt-1 text-right text-[11px] text-slate-400">{form.pic_full_name.length}/60</p>
                  {errors.pic_full_name && (
                    <p className="mt-1.5 text-[11px] text-red-600">{errors.pic_full_name}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="field-pic_phone_number" className="mb-1.5 block text-xs font-medium text-slate-700">
                    {t("customer.picNumber", "PIC Phone Number")} <span className="text-red-500">*</span>
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <CustomSelect
                      ariaLabel="Country calling code"
                      value={phoneCountry}
                      onChange={(val) => {
                        const nextCountry = val as PhoneCountryCode;
                        const country = PHONE_COUNTRIES.find((item) => item.code === nextCountry)!;
                        const nextNational = nationalPhone.slice(0, country.max);
                        handleChange("pic_phone_number", toInternationalPhoneNumber(nextNational, nextCountry));
                      }}
                      className="w-full sm:w-[145px] shrink-0"
                      triggerClassName="h-[42px] rounded-lg px-2.5 text-sm font-normal"
                      menuClassName="w-[210px]"
                      options={PHONE_COUNTRIES.map((country) => ({
                        value: country.code,
                        label: `${country.name} (${country.dialCode})`,
                      }))}
                    />
                    <input
                      id="field-pic_phone_number"
                      type="tel"
                      inputMode="numeric"
                      maxLength={(PHONE_COUNTRIES.find((item) => item.code === phoneCountry)?.max || 13) + 1}
                      autoComplete="tel"
                      value={nationalPhone}
                      onChange={(event) => {
                        const max = PHONE_COUNTRIES.find((item) => item.code === phoneCountry)?.max || 13;
                        const digits = event.target.value.replace(/\D/g, "");
                        const normalized = phoneCountry === "ID" ? digits.replace(/^0+/, "") : digits;
                        const value = normalized.slice(0, max);
                        handleChange("pic_phone_number", toInternationalPhoneNumber(value, phoneCountry));
                      }}
                      placeholder={phoneCountry === "ID" ? "81234567890" : t("customer.phonePlaceholder", "Phone number")}
                      className={`min-w-0 flex-1 rounded-lg border px-3 py-2.5 text-sm transition-all focus:outline-none focus:ring-2 ${errors.pic_phone_number ? "border-red-300 focus:border-red-400 focus:ring-red-500/20" : "border-slate-200 focus:border-blue-400 focus:ring-blue-500/20"}`}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {t("customer.phoneDigitsHint", "Enter {min}–{max} digits, excluding the country code.")
                      .replace("{min}", String(PHONE_COUNTRIES.find((item) => item.code === phoneCountry)?.min ?? 8))
                      .replace("{max}", String(PHONE_COUNTRIES.find((item) => item.code === phoneCountry)?.max ?? 13))}
                  </p>
                  {errors.pic_phone_number && <p className="mt-1.5 text-[11px] text-red-600">{errors.pic_phone_number}</p>}
                </div>

                <div>
                  <label htmlFor="field-address" className="mb-1.5 block text-xs font-medium text-slate-700">
                    {t("customer.address", "Address")} <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <div className="pointer-events-none absolute left-0 top-3 pl-3 text-slate-400"><MapPin className="h-4 w-4" /></div>
                    <textarea
                      id="field-address"
                      maxLength={150}
                      value={form.address}
                      onChange={(event) => handleChange("address", event.target.value)}
                      placeholder={t("customer.addressPlaceholder", "Company address")}
                      rows={2}
                      className={`w-full resize-none rounded-lg border py-2.5 pl-9 pr-4 text-sm focus:outline-none focus:ring-2 ${errors.address ? "border-red-300 focus:border-red-400 focus:ring-red-500/20" : "border-slate-200 focus:border-blue-400 focus:ring-blue-500/20"}`}
                    />
                  </div>
                  <p className="mt-1 text-right text-[11px] text-slate-400">{form.address.length}/150</p>
                  {errors.address && <p className="mt-1.5 text-[11px] text-red-600">{errors.address}</p>}
                </div>
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-100 bg-slate-50/50">
            <button
              type="button"
              onClick={handleClose}
              disabled={isSubmitting}
              className="px-4 py-2.5 text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-50"
            >
              {t("common.cancel", "Cancel")}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t("customer.saving", "Saving...")}</span>
                </>
              ) : (
                <span>{customer ? t("common.save", "Save Changes") : t("companyList.addCompany", "Add Company")}</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
