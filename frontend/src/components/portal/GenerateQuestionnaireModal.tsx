                {t('questionnaireModal.revokedNotice')}
              </div>
            ) : (
              <div className="rounded-xl br-glass-dark text-white p-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone="lime">{t('common.statusPending')}</Badge>
                  <span className="text-[12px] text-[#b4bce0]">
                    {t('questionnaireModal.expiresOn', { date: formatDateTime(created.invitation.expiresAt) })}
                  </span>
                </div>

                <div>
                  <div className="text-[11px] text-[#b4bce0] mb-1">{t('questionnaireModal.invitationLinkHeading')}</div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 bg-white/8 border border-white/15 rounded-lg px-3 py-2 text-[12px] text-white break-all">
                      {fullUrl}
                    </code>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      leftIcon={<Copy className="h-3.5 w-3.5" />}
                      onClick={() => void copyText(fullUrl, t('questionnaireModal.invitationLinkLabel'))}
                    >
                      {t('common.copyLink')}
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-white/12">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-[#c8c4f5]" />
                    <span className="text-[12.5px] text-[#b4bce0]">{t('questionnaireModal.oneTimeAccessCode')}</span>
                    <code className="px-2.5 py-1 rounded-lg bg-[#20254b] text-white font-mono font-bold text-[14px] tracking-widest">
                      {created.accessCode}
                    </code>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    leftIcon={<Copy className="h-3.5 w-3.5" />}
                    onClick={() => void copyText(created.accessCode, t('questionnaireModal.accessCodeLabel'))}
                  >
                    {t('questionnaireModal.copyAccessCode')}
                  </Button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div className="flex items-center gap-2">
                {!revokedDone && (
                  <>
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      disabled={isRevoking}
                      leftIcon={<XCircle className="h-3.5 w-3.5" />}
                      onClick={() => void handleRevoke()}
                    >
                      {isRevoking ? t('questionnaireModal.revoking') : t('questionnaireModal.revokeInvitation')}
                    </Button>
                    <a
                      href={created.portalPath}
                      target="_blank"
                      rel="noreferrer"
                      className="br-glass-btn inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[#d5daf0] bg-white hover:bg-white text-[13px] font-medium text-[#171b3c]"
                    >
                      <ExternalLink className="h-3.5 w-3.5 text-[#171b3c]" />
                      {t('questionnaireModal.openPortal')}
                    </a>
                  </>
                )}
              </div>
              <Button type="button" variant="primary" size="sm" onClick={handleClose}>
                {t('questionnaireModal.done')}
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
