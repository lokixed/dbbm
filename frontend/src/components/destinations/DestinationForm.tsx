import { DestinationLabel } from "@/components/DestinationIcon";
import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import Alert from "xedonium/Alert";
import Button from "xedonium/Button";
import Loader from "xedonium/Loader";
import Field from "xedonium/Field";
import Select from "xedonium/Select";
import { DialogFooter } from "@/components/DialogFrame";
import { ApiError } from "@/api/client";
import {
  useRetentionPreview,
  useSaveDestination,
  useTestDestinationDraft,
} from "@/api/destinations";
import type { DestinationInput, DestinationRecord, RetentionPreview, TestResult } from "@/api/types";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { GdriveFields, type GdriveConnectProps } from "@/components/destinations/GdriveFields";
import { PreviewSummary, RetentionSection } from "@/components/destinations/RetentionSection";
import { TestResultPanel } from "@/components/TestResultPanel";
import { useToast } from "@/components/toast";
import { bindText } from "@/lib/formBinding";
import {
  connectMatchesSaved,
  destinationDefaults,
  destinationSchema,
  parsePolicyValue,
  reconnectInput,
  recordToValues,
  toDestinationInput,
  type DestinationFormValues,
} from "@/lib/destinationForm";
import {
  connectAvailable,
  connectRedirectUri,
  useGdriveConnect,
  type ConnectedFlow,
} from "@/lib/gdriveConnect";
import { buildSecrets, initialSecret, secretPayload, type SecretState } from "@/lib/secrets";

interface DriveSecrets {
  token: SecretState;
  client_secret: SecretState;
}

function initialDriveSecrets(record: DestinationRecord | null, focusToken: boolean): DriveSecrets {
  return {
    token: focusToken ? { action: "set", value: "" } : initialSecret(record?.secrets_set.token ?? false),
    client_secret: initialSecret(record?.secrets_set.client_secret ?? false),
  };
}

function hasSecret(state: SecretState, isSet: boolean): boolean {
  if (state.action === "keep") return isSet;
  return state.action === "set" && secretPayload(state) !== undefined;
}

function typedSecret(state: SecretState): string | undefined {
  return state.action === "set" && state.value.trim() !== "" ? state.value : undefined;
}

/** The add/edit form of a destination; `onDone` is called after a save or on Cancel. */
export function DestinationForm({
  destination,
  focusToken,
  onDone,
}: {
  destination: DestinationRecord | null;
  /** Reconnect flow: open with the token field ready for a new token. */
  focusToken: boolean;
  onDone: () => void;
}) {
  const { toast } = useToast();
  const save = useSaveDestination();
  const test = useTestDestinationDraft();
  const [record, setRecord] = useState<DestinationRecord | null>(destination);
  const [formError, setFormError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const [secrets, setSecrets] = useState(() => initialDriveSecrets(destination, focusToken));
  const [secretErrors, setSecretErrors] = useState<Record<string, string>>({});
  const retentionPreview = useRetentionPreview();
  const [confirm, setConfirm] = useState<{
    values: DestinationFormValues;
    preview: RetentionPreview;
  } | null>(null);

  const form = useForm<DestinationFormValues>({
    resolver: standardSchemaResolver(destinationSchema),
    defaultValues: destination ? recordToValues(destination) : destinationDefaults,
  });
  const { formState, control } = form;
  const errors = formState.errors;
  const busy = save.isPending || test.isPending || retentionPreview.isPending;
  const type = useWatch({ control, name: "type" });
  const scope = useWatch({ control, name: "scope" });
  const clientId = useWatch({ control, name: "clientId" });
  const keepLast = useWatch({ control, name: "keepLast" });
  const keepDays = useWatch({ control, name: "keepDays" });
  const secretsSet = record?.secrets_set ?? {};
  const [reconnectNotice, setReconnectNotice] = useState<string | null>(null);
  const [reconnectSaving, setReconnectSaving] = useState(false);
  // A reconnect of a saved destination stores the new token at once, so leaving the page cannot
  // lose it. Other unsaved edits in the form still wait for Save. A changed client ID or scope
  // falls back to Save, which stores them together with the token.
  const saveReconnect = async (flow: ConnectedFlow): Promise<boolean> => {
    if (!connectMatchesSaved(record, flow.clientId, flow.scope)) return false;
    setFormError(null);
    setReconnectNotice(null);
    setReconnectSaving(true);
    try {
      const saved = await save.mutateAsync({ id: record.id, input: reconnectInput(record, flow.flowId) });
      setRecord(saved);
      setSecrets({
        token: initialSecret(saved.secrets_set.token ?? false),
        client_secret: initialSecret(saved.secrets_set.client_secret ?? false),
      });
      setSecretErrors({});
      setReconnectNotice("Google Drive reconnected and the new token saved. Backups to this destination resume.");
      toast({ title: "Google Drive reconnected", description: saved.name, variant: "success" });
      return true;
    } catch (error) {
      setFormError(
        `Connected, but saving the new token failed: ${error instanceof Error ? error.message : "unknown error"}. Click Save to try again.`,
      );
      return false;
    } finally {
      setReconnectSaving(false);
    }
  };
  const drive = useGdriveConnect(saveReconnect);
  const trimmedClientId = clientId.trim();
  const connected =
    drive.state.phase === "connected" &&
    drive.state.clientId === trimmedClientId &&
    drive.state.scope === scope;
  const storedSecretUsable =
    record?.type === "gdrive" &&
    (record.config.client_id ?? "") === trimmedClientId &&
    secrets.client_secret.action === "keep" &&
    (secretsSet.client_secret ?? false);
  const connectBlocked = !connectAvailable()
    ? "Connect needs DBBM on https. Open DBBM at its https address, or paste a token below."
    : !trimmedClientId
    ? "Enter an OAuth client ID and secret first."
    : !typedSecret(secrets.client_secret) && !storedSecretUsable
      ? "Enter the client secret first."
      : null;
  const connectProps: GdriveConnectProps = {
    state: drive.state,
    connected,
    saving: reconnectSaving,
    savedNotice: reconnectNotice,
    blockedReason: connectBlocked,
    redirectUrl: connectRedirectUri(),
    onConnect: () => {
      setReconnectNotice(null);
      const secret = typedSecret(secrets.client_secret);
      void drive.connect({
        client_id: trimmedClientId,
        scope,
        ...(secret ? { client_secret: secret } : {}),
        ...(!secret && record ? { destination_id: record.id } : {}),
      });
    },
  };
  const retentionChanged =
    record !== null &&
    (parsePolicyValue(keepLast) !== record.retention.keep_last ||
      parsePolicyValue(keepDays) !== record.retention.keep_days);

  const validateSecrets = (values: DestinationFormValues): boolean => {
    const found: Record<string, string> = {};
    if (values.type === "gdrive") {
      if (!connected && !hasSecret(secrets.token, secretsSet.token ?? false)) {
        found.token = "Connect Google Drive, or paste the token printed by rclone authorize.";
      }
      const secretGiven = hasSecret(secrets.client_secret, secretsSet.client_secret ?? false);
      if (values.clientId.trim() && !secretGiven) {
        found.client_secret = "Enter the client secret that belongs to this client ID.";
      } else if (!values.clientId.trim() && secrets.client_secret.action === "set" && secretGiven) {
        found.client_secret = "Enter the client ID too, or leave the secret empty.";
      }
    }
    setSecretErrors(found);
    return Object.keys(found).length === 0;
  };

  const secretsInput = (values: DestinationFormValues) => {
    // Without a client ID a saved client secret is meaningless, so it is cleared with it.
    const clientSecret: SecretState =
      !values.clientId.trim() && secrets.client_secret.action === "keep" && secretsSet.client_secret
        ? { action: "clear" }
        : secrets.client_secret;
    // After Connect the server takes the token from the flow, so none is sent.
    const token: SecretState = connected ? { action: "keep" } : secrets.token;
    return buildSecrets({ token, client_secret: clientSecret });
  };

  const toInput = (values: DestinationFormValues): DestinationInput => {
    const input = toDestinationInput(values, secretsInput(values));
    if (input.type === "gdrive" && connected && drive.state.phase === "connected") {
      return { ...input, token_flow_id: drive.state.flowId };
    }
    return input;
  };

  // Tests the values in the form as they are now, saved or not.
  const runTest = async (values: DestinationFormValues) => {
    setTestError(null);
    setTestResult(null);
    try {
      const result = await test.mutateAsync({
        id: record?.id ?? null,
        input: toInput(values),
      });
      setTestResult(result);
      toast({
        title: result.ok ? "Destination OK" : "Destination check failed",
        description: result.message,
        variant: result.ok ? "success" : "error",
      });
    } catch (error) {
      setTestError(error instanceof Error ? error.message : "Test failed");
    }
  };

  const persist = async (values: DestinationFormValues) => {
      try {
        const saved = await save.mutateAsync({
          id: record?.id ?? null,
          input: toInput(values),
        });
        setRecord(saved);
        form.reset(recordToValues(saved));
        setSecrets(initialDriveSecrets(saved, false));
        drive.reset();
        toast({ title: "Destination saved", description: saved.name, variant: "success" });
        onDone();
      } catch (error) {
        setFormError(error instanceof ApiError || error instanceof Error ? error.message : "Save failed");
      }
  };

  const checkConnection = form.handleSubmit(async (values) => {
    setFormError(null);
    if (!validateSecrets(values)) return;
    await runTest(values);
  });

  const submit = form.handleSubmit(async (values) => {
      setFormError(null);
      if (!validateSecrets(values)) return;
      const keepLastValue = parsePolicyValue(values.keepLast);
      const keepDaysValue = parsePolicyValue(values.keepDays);
      if (record && retentionChanged && (keepLastValue !== null || keepDaysValue !== null)) {
        try {
          const preview = await retentionPreview.mutateAsync({
            id: record.id,
            keepLast: keepLastValue,
            keepDays: keepDaysValue,
          });
          if (preview.delete_runs > 0) {
            setConfirm({ values, preview });
            return;
          }
        } catch (error) {
          setFormError(error instanceof Error ? error.message : "Could not preview the retention policy");
          return;
        }
      }
      await persist(values);
    });

  return (
    <form onSubmit={(event) => event.preventDefault()} className="space-y-5" noValidate>
      <Select
        label="Type"
        disabled={record !== null}
        options={[
          { value: "local", label: <DestinationLabel type="local" /> },
          { value: "gdrive", label: <DestinationLabel type="gdrive" /> },
        ]}
        {...bindText(form, "type")}
      />

      {record?.secrets_error && <Alert tone="danger">{record.secrets_error}</Alert>}

      <Field label="Name" autoComplete="off" {...bindText(form, "name")} error={errors.name?.message} />

      {type === "local" ? (
        <Field
          label="Path"
          helperText="Relative to the backup directory (e.g. daily/mysql). Absolute paths must be inside it."
          placeholder="daily"
          autoComplete="off"
          {...bindText(form, "path")}
          error={errors.path?.message}
        />
      ) : (
        <GdriveFields
          form={form}
          scope={scope}
          clientId={clientId}
          secretsSet={secretsSet}
          token={secrets.token}
          clientSecret={secrets.client_secret}
          onToken={(state) => setSecrets((s) => ({ ...s, token: state }))}
          onClientSecret={(state) => setSecrets((s) => ({ ...s, client_secret: state }))}
          secretErrors={secretErrors}
          focusToken={focusToken}
          connect={connectProps}
        />
      )}

      <RetentionSection
        destinationId={record?.id ?? null}
        form={form}
        keepLast={keepLast}
        keepDays={keepDays}
        unsaved={retentionChanged}
      />

      {formError && <Alert tone="danger">{formError}</Alert>}

      <TestResultPanel
        pending={test.isPending}
        result={testResult}
        error={testError}
        pendingDescription={
          type === "gdrive"
            ? "Checking the Drive folder (created if missing), the free space, and uploading, verifying and deleting a small test file. This can take up to 2 minutes."
            : "Checking that the folder exists and is writable, and the free space."
        }
      />

      <ConfirmDialog
        open={confirm !== null}
        title="Apply the new retention policy?"
        description={
          confirm
            ? `${confirm.preview.delete_runs} backup run(s) (${confirm.preview.delete_artifacts} file(s)) ` +
              "will be deleted at the next retention pass (after the next run, at housekeeping, or when " +
              "you run retention now)."
            : ""
        }
        confirmLabel="Save policy"
        pendingLabel="Saving..."
        pending={save.isPending}
        onConfirm={() => {
          if (!confirm) return;
          const { values } = confirm;
          setConfirm(null);
          void persist(values);
        }}
        onCancel={() => setConfirm(null)}
      />
      {confirm && <PreviewSummary preview={confirm.preview} />}

      <DialogFooter>
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <Button type="button" variant="secondary" onClick={checkConnection} disabled={busy}>
            {test.isPending ? (
              <span className="inline-flex items-center gap-2">
                <Loader variant="spinner" size="sm" label="Testing connection" /> Testing...
              </span>
            ) : (
              "Test connection"
            )}
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={onDone} disabled={busy}>
              Cancel
            </Button>
            <Button type="button" onClick={submit} disabled={busy}>
              Save
            </Button>
          </div>
        </div>
      </DialogFooter>
    </form>
  );
}
