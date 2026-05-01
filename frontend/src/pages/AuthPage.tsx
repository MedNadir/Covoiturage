import { Car, Leaf, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { LoginForm } from '../components/LoginForm';
import { RegisterForm } from '../components/RegisterForm';
import { ImageWithFallback } from '../components/figma/ImageWithFallback';
import { useTheme } from '../contexts/ThemeContext';
import logoLaCite from 'figma:asset/c331947bfe80078cafea0ac4b7dfaf2950c53842.png';

export default function AuthPage() {
  const [isLogin, setIsLogin] = useState(true);
  const { setTheme } = useTheme();

  useEffect(() => {
    setTheme('light');
  }, [setTheme]);

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      <div className="flex-1 flex flex-col justify-center bg-emerald-50 dark:bg-emerald-950/35 text-foreground overflow-y-auto">
        <div className="lg:hidden relative bg-gradient-to-br from-green-600 to-emerald-700 px-6 py-10 text-white text-center overflow-hidden">
          <div className="absolute inset-0 opacity-20">
            <ImageWithFallback
              src="https://images.unsplash.com/photo-1720089025282-1dd80d3861d4?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxzdHVkZW50cyUyMGNhcnBvb2xpbmclMjB0b2dldGhlciUyMGNhcnxlbnwxfHx8fDE3NzAyNjYwMDF8MA&ixlib=rb-4.1.0&q=80&w=1080"
              alt="Students carpooling"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="relative z-10">
            <Link to="/" className="mx-auto mb-4 block" aria-label="Retour a l'accueil">
              <img src={logoLaCite} alt="La Cite" className="h-12 mx-auto drop-shadow-lg" />
            </Link>
            <h2 className="mb-2">Covoiturage Etudiant</h2>
            <p className="text-green-50 text-sm max-w-sm mx-auto">
              Partagez vos trajets entre etudiants de La Cite
            </p>
          </div>
        </div>

        <div className="w-full max-w-md mx-auto px-4 py-6 lg:py-8">
          <div className="hidden lg:flex items-center justify-center mb-8">
            <Link to="/" aria-label="Retour a l'accueil">
              <img src={logoLaCite} alt="La Cite" className="h-16" />
            </Link>
          </div>

          {isLogin ? (
            <LoginForm onSwitchToRegister={() => setIsLogin(false)} />
          ) : (
            <RegisterForm onSwitchToLogin={() => setIsLogin(true)} />
          )}
        </div>
      </div>

      <div className="hidden lg:flex flex-1 bg-gradient-to-br from-green-600 via-green-700 to-emerald-800 relative overflow-hidden">
        <div className="absolute inset-0 bg-black/20"></div>

        <ImageWithFallback
          src="https://images.unsplash.com/photo-1657222214001-2819cece6490?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxmcmllbmRzJTIwcm9hZCUyMHRyaXAlMjBjYXJ8ZW58MXx8fHwxNzcwMjY2MDAyfDA&ixlib=rb-4.1.0&q=80&w=1080"
          alt="Students carpooling together"
          className="absolute inset-0 w-full h-full object-cover mix-blend-overlay opacity-30"
        />

        <div className="relative z-10 flex flex-col justify-center px-16 text-white">
          <h2 className="mb-6">Le covoiturage dedie aux etudiants</h2>
          <p className="text-xl mb-12 text-green-50">
            Partagez vos trajets quotidiens entre etudiants de La Cite. Economique, ecologique et convivial.
          </p>

          <div className="space-y-6">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 bg-white/10 backdrop-blur-sm rounded-lg flex items-center justify-center flex-shrink-0">
                <Car className="w-6 h-6" />
              </div>
              <div>
                <h3 className="mb-1">Economisez sur vos deplacements</h3>
                <p className="text-green-100">
                  Partagez les frais d'essence et de stationnement avec d'autres etudiants
                </p>
              </div>
            </div>

            <div className="flex items-start gap-4">
              <div className="w-12 h-12 bg-white/10 backdrop-blur-sm rounded-lg flex items-center justify-center flex-shrink-0">
                <Leaf className="w-6 h-6" />
              </div>
              <div>
                <h3 className="mb-1">Reduisez votre empreinte carbone</h3>
                <p className="text-green-100">
                  Contribuez a un campus plus vert en reduisant le nombre de vehicules
                </p>
              </div>
            </div>

            <div className="flex items-start gap-4">
              <div className="w-12 h-12 bg-white/10 backdrop-blur-sm rounded-lg flex items-center justify-center flex-shrink-0">
                <Users className="w-6 h-6" />
              </div>
              <div>
                <h3 className="mb-1">Rencontrez d'autres etudiants</h3>
                <p className="text-green-100">
                  Voyagez avec des etudiants verifies de La Cite et elargissez votre reseau
                </p>
              </div>
            </div>
          </div>

          <div className="mt-12 pt-8 border-t border-white/20">
            <div className="flex items-center gap-8">
              <div>
                <div className="mb-1">3,500+</div>
                <p className="text-sm text-green-100">Covoitureurs actifs</p>
              </div>
              <div>
                <div className="mb-1">15,000+</div>
                <p className="text-sm text-green-100">Trajets partages</p>
              </div>
              <div>
                <div className="mb-1">45 tonnes</div>
                <p className="text-sm text-green-100">CO2 economise</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
