import { CheckCircle2, PlusSquare, Share, Smartphone, WifiOff } from 'lucide-react';
import { Card, PageHeader, SectionTitle } from '@/components/common/ui';
import { isIOS, isStandalone } from '@/utils/platform';
import { usePwa } from '@/contexts/PwaContext';

export default function InstallPage() {
  const standalone = isStandalone();
  const { offlineReady } = usePwa();
  return (
    <div className="animate-fade-in">
      <PageHeader title="Instalar no iPhone" back />
      {standalone ? (
        <Card className="border-success/40">
          <CheckCircle2 className="size-6 text-success" aria-hidden />
          <p className="mt-2">Você está usando o MyTraining instalado na Tela de Início.</p>
        </Card>
      ) : (
        <Card className="border-warning/40">
          <p className="text-sm">
            {isIOS() ? 'Você está no navegador.' : 'Para a melhor experiência, use o Safari no iPhone.'} Instale o app{' '}
            <strong>antes</strong> de importar vídeos e cadastrar dados: no iOS, o app instalado pode ter armazenamento separado do Safari, e os
            dados de um não aparecem no outro.
          </p>
        </Card>
      )}

      <SectionTitle>Passo a passo (Safari)</SectionTitle>
      <ol className="flex flex-col gap-2">
        {[
          { icon: Smartphone, text: 'Abra o endereço do MyTraining no Safari, com internet.' },
          { icon: Share, text: 'Toque no botão Compartilhar (quadrado com uma seta para cima), na barra inferior ou superior.' },
          { icon: PlusSquare, text: 'Role as opções e toque em "Adicionar à Tela de Início". Confirme em "Adicionar".' },
          { icon: CheckCircle2, text: 'Abra o MyTraining pelo novo ícone. Aguarde alguns segundos com internet para a preparação offline.' },
          { icon: WifiOff, text: 'Pronto: ative o modo avião e teste — o app deve abrir e funcionar normalmente.' },
        ].map((s, i) => (
          <li key={i} className="flex gap-3 rounded-2xl border border-line bg-card p-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent font-bold text-on-accent">{i + 1}</span>
            <s.icon className="mt-1 size-5 shrink-0 text-accent-text" aria-hidden />
            <span className="text-sm">{s.text}</span>
          </li>
        ))}
      </ol>

      <SectionTitle>Estado neste aparelho</SectionTitle>
      <Card>
        <p className="text-sm">
          Modo offline: <strong>{offlineReady ? 'preparado' : 'ainda não confirmado'}</strong>
        </p>
        <p className="mt-2 text-sm text-muted">
          Atualizações do app são baixadas quando houver internet e só são aplicadas quando você tocar em "Atualizar" — nunca durante um
          treino. Seus dados não são apagados em atualizações.
        </p>
      </Card>
    </div>
  );
}
