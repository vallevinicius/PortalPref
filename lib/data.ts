import { UserRole } from '@prisma/client'
import { isModoTotal, type ModoTotal } from '@/lib/modo-total'
import { isTipoValor, type TipoValor } from '@/lib/format-valor'
import { prisma } from '@/lib/prisma'
import { isTipoGrafico, type TipoGrafico } from '@/lib/tipo-grafico'

export interface Secretaria {
  id: number
  nome: string
  slug: string
  secretario_nome: string | null
  projetos_count: number
}

export interface SecretariaAdmin {
  id: number
  username: string
  secretaria_id: number
  secretaria_nome: string
}

export interface SuperAdmin {
  id: number
  username: string
  canEdit: boolean
}

export interface ProjetoAdmin {
  id: number
  username: string
  projeto_id: number
}

export interface AssignableProjetoUser {
  id: number
  username: string
  projetos_atuais: string[]
}

export interface UsuarioResumo {
  id: number
  username: string
  email: string | null
  role: 'secretaria_admin' | 'projeto_admin'
  secretaria_id: number | null
  secretaria_nome: string | null
  projetos: { id: number; nome: string }[]
}

export interface Indicador {
  id: number
  titulo: string
  valor: number
  unidade: string | null
  tipo_valor: TipoValor
  tipo_grafico: TipoGrafico
  categoria: string | null
  modo_total_padrao: ModoTotal
  data_referencia: string
}

export interface IndicadorEscala {
  titulo: string
  valor_minimo: number
  valor_maximo: number
  crescente_melhor: boolean
}

export interface ProjetoResumo {
  id: number
  nome: string
  secretaria_id: number
  secretaria_nome: string
  prazo_atualizacao_dias: number | null
  ultima_atualizacao: string | null
}

export interface Projeto {
  id: number
  nome: string
  descricao: string | null
  responsavel_nome: string | null
  responsavel_telefone: string | null
  prazo_atualizacao_dias: number | null
  ultima_atualizacao: string | null
  secretaria_id: number
  secretaria_nome: string
  indicadores: Indicador[]
  escalas: IndicadorEscala[]
}

function formatDate(date: Date) {
  return date.toISOString().slice(0, 10)
}

function mapIndicador(indicador: {
  id: number
  titulo: string
  valor: unknown
  unidade: string | null
  tipoValor: string
  tipoGrafico: string
  categoria: string | null
  modoTotalPadrao: string
  dataReferencia: Date
}): Indicador {
  return {
    id: indicador.id,
    titulo: indicador.titulo,
    valor: Number(indicador.valor),
    unidade: indicador.unidade,
    tipo_valor: isTipoValor(indicador.tipoValor) ? indicador.tipoValor : 'numero',
    tipo_grafico: isTipoGrafico(indicador.tipoGrafico) ? indicador.tipoGrafico : 'barras',
    categoria: indicador.categoria,
    modo_total_padrao: isModoTotal(indicador.modoTotalPadrao) ? indicador.modoTotalPadrao : 'soma',
    data_referencia: formatDate(indicador.dataReferencia),
  }
}

function mapProjeto(projeto: {
  id: number
  nome: string
  descricao: string | null
  responsavelNome: string | null
  responsavelTelefone: string | null
  prazoAtualizacaoDias: number | null
  secretariaId: number
  secretaria: { id: number; nome: string }
  indicadores: Array<{
    id: number
    titulo: string
    valor: unknown
    unidade: string | null
    tipoValor: string
    tipoGrafico: string
    categoria: string | null
    modoTotalPadrao: string
    dataReferencia: Date
  }>
  indicadorEscalas: Array<{
    titulo: string
    valorMinimo: unknown
    valorMaximo: unknown
    crescenteMelhor: boolean
  }>
}): Projeto {
  const indicadores = projeto.indicadores.map(mapIndicador)
  return {
    id: projeto.id,
    nome: projeto.nome,
    descricao: projeto.descricao,
    responsavel_nome: projeto.responsavelNome,
    responsavel_telefone: projeto.responsavelTelefone,
    prazo_atualizacao_dias: projeto.prazoAtualizacaoDias,
    ultima_atualizacao: indicadores.length > 0 ? indicadores[indicadores.length - 1].data_referencia : null,
    secretaria_id: projeto.secretariaId,
    secretaria_nome: projeto.secretaria.nome,
    indicadores,
    escalas: projeto.indicadorEscalas.map((escala) => ({
      titulo: escala.titulo,
      valor_minimo: Number(escala.valorMinimo),
      valor_maximo: Number(escala.valorMaximo),
      crescente_melhor: escala.crescenteMelhor,
    })),
  }
}

const projetoRelations = {
  secretaria: { select: { id: true, nome: true } },
  indicadores: {
    orderBy: { dataReferencia: 'asc' as const },
    select: {
      id: true,
      titulo: true,
      valor: true,
      unidade: true,
      tipoValor: true,
      tipoGrafico: true,
      categoria: true,
      modoTotalPadrao: true,
      dataReferencia: true,
    },
  },
  indicadorEscalas: {
    select: {
      titulo: true,
      valorMinimo: true,
      valorMaximo: true,
      crescenteMelhor: true,
    },
  },
}

export async function getSecretariaById(id: number): Promise<Secretaria | null> {
  const secretaria = await prisma.secretaria.findUnique({
    where: { id },
    select: {
      id: true,
      nome: true,
      slug: true,
      secretarioNome: true,
      _count: { select: { projetos: true } },
    },
  })

  if (!secretaria) return null

  return {
    id: secretaria.id,
    nome: secretaria.nome,
    slug: secretaria.slug,
    secretario_nome: secretaria.secretarioNome,
    projetos_count: secretaria._count.projetos,
  }
}

export async function getProjetoAdminByProjetoId(projetoId: number): Promise<ProjetoAdmin | null> {
  const link = await prisma.projetoResponsavel.findFirst({
    where: { projetoId },
    orderBy: { createdAt: 'asc' },
    select: { user: { select: { id: true, username: true } } },
  })

  if (!link) return null

  return {
    id: link.user.id,
    username: link.user.username,
    projeto_id: projetoId,
  }
}

export async function getAssignableProjetoUsers(secretariaId: number): Promise<AssignableProjetoUser[]> {
  const users = await prisma.user.findMany({
    where: {
      role: UserRole.projeto_admin,
      projetosResponsavel: { every: { projeto: { secretariaId } } },
      OR: [{ secretariaId }, { secretariaId: null }],
    },
    orderBy: { username: 'asc' },
    select: {
      id: true,
      username: true,
      projetosResponsavel: {
        orderBy: { createdAt: 'asc' },
        select: { projeto: { select: { nome: true } } },
      },
    },
  })

  return users.map((user) => ({
    id: user.id,
    username: user.username,
    projetos_atuais: user.projetosResponsavel.map((link) => link.projeto.nome),
  }))
}

export async function getProjetosPorIds(ids: number[]): Promise<Projeto[]> {
  if (ids.length === 0) return []

  const projetos = await prisma.projeto.findMany({
    where: { id: { in: ids } },
    orderBy: { nome: 'asc' },
    include: projetoRelations,
  })

  return projetos.map(mapProjeto)
}

export async function getSecretarias(): Promise<Secretaria[]> {
  const secretarias = await prisma.secretaria.findMany({
    orderBy: { nome: 'asc' },
    select: {
      id: true,
      nome: true,
      slug: true,
      secretarioNome: true,
      _count: { select: { projetos: true } },
    },
  })

  return secretarias.map((secretaria) => ({
    id: secretaria.id,
    nome: secretaria.nome,
    slug: secretaria.slug,
    secretario_nome: secretaria.secretarioNome,
    projetos_count: secretaria._count.projetos,
  }))
}

export async function getSecretariaAdmins(): Promise<SecretariaAdmin[]> {
  const users = await prisma.user.findMany({
    where: { role: UserRole.secretaria_admin },
    orderBy: [{ secretaria: { nome: 'asc' } }, { username: 'asc' }],
    select: {
      id: true,
      username: true,
      secretariaId: true,
      secretaria: { select: { nome: true } },
    },
  })

  return users.flatMap((user) => {
    if (user.secretariaId === null || !user.secretaria) return []
    return [{
      id: user.id,
      username: user.username,
      secretaria_id: user.secretariaId,
      secretaria_nome: user.secretaria.nome,
    }]
  })
}

export async function getSuperAdmins(): Promise<SuperAdmin[]> {
  const users = await prisma.user.findMany({
    where: { role: UserRole.super_admin },
    orderBy: { username: 'asc' },
    select: { id: true, username: true, canEdit: true },
  })

  return users
}

// Sem secretariaId: lista todos os secretários e responsáveis de projeto (visão da prefeita).
// Com secretariaId: lista só os responsáveis de projeto dessa secretaria, inclusive os que
// ainda não têm projeto (visão do secretário, que só pode gerenciar gente da própria pasta).
// Contas antigas sem secretaria gravada entram pela secretaria dos projetos que já têm.
export async function getAllUsers(secretariaId?: number): Promise<UsuarioResumo[]> {
  const users = await prisma.user.findMany({
    where:
      secretariaId !== undefined
        ? {
            role: UserRole.projeto_admin,
            projetosResponsavel: { every: { projeto: { secretariaId } } },
            OR: [{ secretariaId }, { secretariaId: null, projetosResponsavel: { some: {} } }],
          }
        : { role: { in: [UserRole.secretaria_admin, UserRole.projeto_admin] } },
    orderBy: [{ username: 'asc' }],
    select: {
      id: true,
      username: true,
      email: true,
      role: true,
      secretariaId: true,
      secretaria: { select: { nome: true } },
      projetosResponsavel: {
        orderBy: { createdAt: 'asc' },
        select: { projeto: { select: { id: true, nome: true, secretariaId: true, secretaria: { select: { nome: true } } } } },
      },
    },
  })

  return users.map((user) => {
    const primeiroProjeto = user.projetosResponsavel[0]?.projeto ?? null
    return {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role as 'secretaria_admin' | 'projeto_admin',
      secretaria_id: user.secretariaId ?? primeiroProjeto?.secretariaId ?? null,
      secretaria_nome: user.secretaria?.nome ?? primeiroProjeto?.secretaria.nome ?? null,
      projetos: user.projetosResponsavel.map((link) => ({ id: link.projeto.id, nome: link.projeto.nome })),
    }
  })
}

export async function getProjetoComIndicadores(projetoId: number): Promise<Projeto | null> {
  const projeto = await prisma.projeto.findUnique({
    where: { id: projetoId },
    include: projetoRelations,
  })

  return projeto ? mapProjeto(projeto) : null
}

export async function getProjetosComIndicadores(secretariaId: number): Promise<Projeto[]> {
  const projetos = await prisma.projeto.findMany({
    where: { secretariaId },
    orderBy: { createdAt: 'desc' },
    include: projetoRelations,
  })

  return projetos.map(mapProjeto)
}

export async function getProjetosResumo(): Promise<ProjetoResumo[]> {
  const projetos = await prisma.projeto.findMany({
    orderBy: { nome: 'asc' },
    select: {
      id: true,
      nome: true,
      secretariaId: true,
      secretaria: { select: { nome: true } },
      prazoAtualizacaoDias: true,
      indicadores: {
        orderBy: { dataReferencia: 'desc' },
        take: 1,
        select: { dataReferencia: true },
      },
    },
  })

  return projetos.map((projeto) => ({
    id: projeto.id,
    nome: projeto.nome,
    secretaria_id: projeto.secretariaId,
    secretaria_nome: projeto.secretaria.nome,
    prazo_atualizacao_dias: projeto.prazoAtualizacaoDias,
    ultima_atualizacao: projeto.indicadores[0] ? formatDate(projeto.indicadores[0].dataReferencia) : null,
  }))
}
