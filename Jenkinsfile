// Jenkins equivalent of .github/workflows/security.yml: the same scanners, the same
// gates and the same DefectDojo import, for teams that run Jenkins.
// Needs an agent with Docker, Node.js 24 and Python 3, and these credentials:
//   defectdojo-url (secret text), defectdojo-token (secret text), sonar-token (secret text)
pipeline {
    agent { label 'docker' }

    options {
        timeout(time: 90, unit: 'MINUTES')
        timestamps()
        disableConcurrentBuilds(abortPrevious: true)
    }

    triggers {
        // Weekly run, so new CVEs in unchanged dependencies are found too.
        cron('H 5 * * 1')
    }

    environment {
        REPORTS = 'security-reports'
        TRIVY = 'aquasec/trivy:0.77.0'
    }

    stages {
        stage('Prepare') {
            steps {
                sh 'mkdir -p "$REPORTS"'
            }
        }

        stage('Secrets - gitleaks') {
            steps {
                sh '''
                    docker run --rm -v "$PWD":/repo -w /repo ghcr.io/gitleaks/gitleaks:v8.28.0 \
                      git . --config .gitleaks.toml --redact --no-banner \
                      --report-format json --report-path "$REPORTS/gitleaks.json"
                '''
            }
        }

        stage('Analysis') {
            parallel {
                stage('SAST - Semgrep') {
                    steps {
                        sh '''
                            docker run --rm -v "$PWD":/src -w /src semgrep/semgrep:1.189.0 \
                              semgrep scan --metrics=off --config p/owasp-top-ten --config p/javascript \
                              --config p/nodejs --config p/expressjs --config p/dockerfile \
                              --json-output "$REPORTS/semgrep.json" --severity ERROR --error
                        '''
                    }
                }

                stage('SAST - SonarQube') {
                    when { expression { env.SONAR_HOST_URL } }
                    steps {
                        withCredentials([string(credentialsId: 'sonar-token', variable: 'SONAR_TOKEN')]) {
                            sh '''
                                docker run --rm -e SONAR_HOST_URL -e SONAR_TOKEN -v "$PWD":/usr/src \
                                  sonarsource/sonar-scanner-cli -Dsonar.qualitygate.wait=true
                            '''
                        }
                    }
                }

                stage('SCA - npm audit') {
                    steps {
                        sh '''
                            for component in backend frontend; do
                              (cd "$component" && npm audit --json > "../$REPORTS/npm-audit-$component.json" || true)
                              (cd "$component" && npm audit --audit-level=high)
                            done
                        '''
                    }
                }

                stage('IaC - Trivy config') {
                    steps {
                        sh '''
                            docker run --rm -v "$PWD":/src $TRIVY config --quiet \
                              --ignorefile /src/.trivyignore.yaml --format json \
                              --output "/src/$REPORTS/trivy-config.json" /src
                            docker run --rm -v "$PWD":/src $TRIVY config --quiet \
                              --ignorefile /src/.trivyignore.yaml --severity HIGH,CRITICAL --exit-code 1 /src
                        '''
                    }
                }
            }
        }

        stage('Containers - Trivy') {
            steps {
                sh '''
                    for component in backend frontend planning-service; do
                      image="laprizza-$component:$BUILD_NUMBER"
                      docker build --tag "$image" "$component"
                      run() { docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v "$PWD":/src \
                        $TRIVY image --quiet --ignorefile /src/.trivyignore.yaml --scanners vuln,secret "$@" "$image"; }
                      run --format json --output "/src/$REPORTS/trivy-$component.json"
                      run --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1
                    done
                '''
            }
        }

        stage('DAST - OWASP ZAP') {
            steps {
                sh '''
                    (cd backend && npm ci --ignore-scripts --no-audit --no-fund)
                    security/dast/stack.sh up
                    security/dast/zap-baseline.sh
                    security/dast/zap-api-scan.sh
                    node security/pentest/pentest.mjs
                '''
            }
            post {
                always {
                    sh 'security/dast/stack.sh down || true'
                    sh 'cp -r security/reports/zap "$REPORTS"/ || true'
                }
            }
        }
    }

    post {
        always {
            archiveArtifacts artifacts: "${REPORTS}/**", allowEmptyArchive: true
            withCredentials([
                string(credentialsId: 'defectdojo-url', variable: 'DEFECTDOJO_URL'),
                string(credentialsId: 'defectdojo-token', variable: 'DEFECTDOJO_TOKEN')
            ]) {
                sh '''
                    python3 security/defectdojo/upload_reports.py --reports "$REPORTS" \
                      --product LaPrizza --engagement "Jenkins $BRANCH_NAME" \
                      --commit "$GIT_COMMIT" --branch "$BRANCH_NAME" --build "$BUILD_NUMBER"
                '''
            }
        }
    }
}
