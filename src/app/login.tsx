import { useState } from 'react';

import { supabase } from '@/lib/supabase';
import { Button, ErrorText, Field, Screen, Text } from '@/ui/components';

/** Login sin contraseña: llega un código por mail. Igual en web y en el teléfono. */
export default function Login() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendCode = async () => {
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { shouldCreateUser: true },
    });
    setBusy(false);
    if (error) setError(error.message);
    else setStep('code');
  };

  const verify = async () => {
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.verifyOtp({
      email: email.trim().toLowerCase(),
      token: code.trim(),
      type: 'email',
    });
    setBusy(false);
    if (error) setError('El código no es válido o venció. Pedí uno nuevo.');
    // Si sale bien, el AuthProvider recibe la sesión y la navegación cambia sola.
  };

  return (
    <Screen>
      <Text variant="title">Wedora</Text>
      <Text variant="heading" tone="muted">
        Organicen la boda entre los dos y la planner.
      </Text>
      {step === 'email' ? (
        <>
          <Text tone="muted">Te mandamos un código por mail para entrar. No hace falta contraseña.</Text>
          <Field
            label="Mail"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            onSubmitEditing={sendCode}
          />
          <ErrorText error={error} />
          <Button title="Mandarme el código" onPress={sendCode} loading={busy} disabled={!email.includes('@')} />
        </>
      ) : (
        <>
          <Text tone="muted">Escribí el código que llegó a {email}.</Text>
          <Field
            label="Código"
            value={code}
            onChangeText={(t) => setCode(t.replace(/\D/g, ''))}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            maxLength={10}
            onSubmitEditing={verify}
          />
          <ErrorText error={error} />
          <Button title="Entrar" onPress={verify} loading={busy} disabled={code.length < 6} />
          <Button title="Usar otro mail" variant="link" onPress={() => setStep('email')} />
        </>
      )}
    </Screen>
  );
}
