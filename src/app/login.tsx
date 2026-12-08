import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/AuthProvider';
import { Button, ErrorText, Field, Loading, Screen, Text } from '@/ui/components';

/** Login sin contraseña: llega un código por mail. Igual en web y en el teléfono. */
export default function Login() {
  const { session } = useAuth();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);

  // TEMPORAL: sacar cuando haya SMTP propio.
  // Si el link del mail venció o ya se usó, Supabase vuelve a /login#error=…: se avisa y se saca de la URL.
  // Expo Router guarda el hash como parámetro "#", así que se limpia con setParams y no con history.
  const { '#': hash } = useLocalSearchParams<{ '#'?: string }>();
  const linkFailed = Platform.OS === 'web' && new URLSearchParams(hash).has('error');
  const [error, setError] = useState<string | null>(linkFailed ? 'El link venció o ya se usó. Pedí uno nuevo.' : null);
  useEffect(() => {
    if (linkFailed) router.setParams({ '#': undefined });
  }, [linkFailed]);

  const sendCode = async () => {
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: {
        shouldCreateUser: true,
        // TEMPORAL: sacar cuando haya SMTP propio. Sin plantilla propia llega un link: que vuelva a esta web.
        // A /login y no a /: con sesión, /login siempre redirige, y así Expo Router no vuelve a poner
        // el #access_token=… en la URL (lo guarda como parámetro de la ruta en la que se abrió).
        emailRedirectTo: Platform.OS === 'web' ? `${window.location.origin}/login` : undefined,
      },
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

  // Ya entró y se está cargando su boda: la navegación la saca de acá en un instante.
  if (session) return <Loading />;

  return (
    <Screen edges={['top', 'bottom']}>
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
          {/* TEMPORAL: sacar cuando haya SMTP propio. */}
          {Platform.OS === 'web' && (
            <Text variant="small" tone="muted">
              ¿Te llegó un link en vez de un código? Abrilo en este mismo navegador.
            </Text>
          )}
          <ErrorText error={error} />
          <Button title="Entrar" onPress={verify} loading={busy} disabled={code.length < 6} />
          <Button title="Usar otro mail" variant="link" onPress={() => setStep('email')} />
        </>
      )}
    </Screen>
  );
}
